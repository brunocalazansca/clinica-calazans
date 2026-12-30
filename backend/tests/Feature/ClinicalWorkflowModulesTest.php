<?php

namespace Tests\Feature;

use App\Models\ClinicalDocument;
use App\Models\ClinicalVisit;
use App\Models\Doctor;
use App\Models\Patient;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ClinicalWorkflowModulesTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
    }

    private function createUserWithRole(string $role, array $overrides = []): User
    {
        $user = User::factory()->create($overrides);
        $user->assignRole($role);

        return $user;
    }

    public function test_queue_priority_ordering_and_call_next_workflow(): void
    {
        $reception = $this->createUserWithRole('recepcao');
        $doctorUser = $this->createUserWithRole('medico');
        $patientUser = $this->createUserWithRole('paciente');

        $patientNormal = Patient::create(['full_name' => 'Carlos Normal', 'cpf' => '101.101.101-01']);
        $patientUrgent = Patient::create(['full_name' => 'Ana Urgente', 'cpf' => '202.202.202-02']);
        $doctor = Doctor::create([
            'user_id' => $doctorUser->id,
            'full_name' => 'Dra. Marina Costa',
            'crm' => 'CRM-DF 8899',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        // Patient role must be forbidden from clinical queue
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/queue')->assertForbidden();

        Sanctum::actingAs($reception);

        // Manual queue creation endpoint must not exist (queue is populated from registered exams)
        $this->postJson('/api/queue', [
            'patient_id' => $patientNormal->id,
            'doctor_id' => $doctor->id,
            'service_type' => 'consulta',
            'priority' => 'normal',
        ])->assertStatus(405);

        $this->postJson('/api/exams', [
            'patient_id' => $patientNormal->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassom',
            'title' => 'Ultrassonografia Pélvica',
            'send_to_queue' => true,
            'queue_priority' => 'normal',
            'register_in_cash' => false,
        ])->assertCreated();

        $urgentExam = $this->postJson('/api/exams', [
            'patient_id' => $patientUrgent->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassom',
            'title' => 'Ultrassonografia Abdominal',
            'send_to_queue' => true,
            'queue_priority' => 'urgente',
            'register_in_cash' => false,
        ])->assertCreated();

        $urgentQueueId = (string) $urgentExam->json('data.queue_entry_id');
        $this->assertNotEmpty($urgentQueueId);

        // Designated doctor calls next -> must pick urgent ultrasound patient first
        Sanctum::actingAs($doctorUser);
        $called = $this->postJson('/api/queue/call-next');

        $called
            ->assertOk()
            ->assertJsonPath('data.id', $urgentQueueId)
            ->assertJsonPath('data.status', 'chamado');

        $this->assertNotNull($called->json('data.called_at'));

        // Transition status to em_atendimento and finalizado
        $this->patchJson("/api/queue/{$urgentQueueId}/status", [
            'status' => 'em_atendimento',
        ])->assertOk()->assertJsonPath('data.status', 'em_atendimento');

        $this->patchJson("/api/queue/{$urgentQueueId}/status", [
            'status' => 'finalizado',
        ])->assertOk()->assertJsonPath('data.status', 'finalizado');
    }

    public function test_visits_documents_pdf_payload_and_patient_history(): void
    {
        $doctorUser = $this->createUserWithRole('medico', ['name' => 'Dr. João Med']);
        Sanctum::actingAs($doctorUser);

        $patient = Patient::create(['full_name' => 'Beatriz Lima', 'cpf' => '303.303.303-03']);
        $doctor = Doctor::create([
            'user_id' => $doctorUser->id,
            'full_name' => 'Dr. João Med',
            'crm' => 'CRM-DF 44556',
            'specialty' => 'Gastroenterologia',
            'active' => true,
        ]);

        $visit = $this->postJson('/api/visits', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'visit_date' => '2026-12-25',
            'chief_complaint' => 'Dor epigástrica',
            'anamnesis' => 'Sintomas há 2 semanas',
            'diagnosis' => 'Dispepsia funcional',
            'conduct' => 'Inibidor de bomba de prótons',
            'status' => 'finalizado',
        ])->assertCreated();

        $document = $this->postJson('/api/clinical-documents', [
            'visit_id' => $visit->json('data.id'),
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'receituario',
            'title' => 'Receituário Gastrite Leve',
            'content' => 'Omeprazol 20mg - tomar 1 cápsula em jejum por 30 dias.',
        ])->assertCreated()
            ->assertJsonPath('data.title', 'Receituário Gastrite Leve');

        $this->getJson("/api/clinical-documents/{$document->json('data.id')}/pdf-payload")
            ->assertOk()
            ->assertJsonPath('data.clinic.name', 'Calazans Medicina e Diagnóstico')
            ->assertJsonPath('data.doctor.crm', 'CRM-DF 44556')
            ->assertJsonPath('data.patient.full_name', 'Beatriz Lima');

        $this->getJson("/api/patients/{$patient->id}/clinical-history")
            ->assertOk()
            ->assertJsonCount(1, 'data.visits')
            ->assertJsonCount(1, 'data.documents');

        // Clinical protocols routes and table must no longer exist
        $this->getJson('/api/protocols')->assertNotFound();
        $this->assertFalse(\Illuminate\Support\Facades\Schema::hasTable('clinical_protocols'));
    }

    public function test_structured_clinical_document_types_persist_pdf_settings_and_enforce_immutability(): void
    {
        $doctorUser = $this->createUserWithRole('medico');
        Sanctum::actingAs($doctorUser);

        $patient = Patient::create(['full_name' => 'Fernanda Souza', 'cpf' => '505.505.505-05']);
        $doctor = Doctor::create([
            'user_id' => $doctorUser->id,
            'full_name' => 'Dra. Camila Calazans',
            'crm' => 'CRM-GO 22334',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        // 1. Receituário de Controle Especial with buyer info & 2-via config
        $special = $this->postJson('/api/clinical-documents', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'receituario_controle_especial',
            'title' => 'Receituário de Controle Especial',
            'content' => '1. Clonazepam 0,5mg — 1 comp. à noite por 30 dias.',
            'pdf_settings' => [
                'template' => 'receituario_controle_especial',
                'patient_address' => 'Qd 10 Lt 05 - Planaltina-GO',
                'include_second_via' => true,
                'second_via_layout' => 'side_by_side',
                'buyer_info' => [
                    'name' => 'Carlos Souza',
                    'rg' => '1234567 SSP-GO',
                    'city' => 'Planaltina',
                    'uf' => 'GO',
                ],
            ],
        ])->assertCreated()
            ->assertJsonPath('data.type', 'receituario_controle_especial')
            ->assertJsonPath('data.pdf_settings.patient_address', 'Qd 10 Lt 05 - Planaltina-GO')
            ->assertJsonPath('data.pdf_settings.include_second_via', true)
            ->assertJsonPath('data.pdf_settings.second_via_layout', 'side_by_side')
            ->assertJsonPath('data.pdf_settings.buyer_info.rg', '1234567 SSP-GO');

        $this->getJson("/api/clinical-documents/{$special->json('data.id')}/pdf-payload")
            ->assertOk()
            ->assertJsonPath('data.document.type', 'receituario_controle_especial')
            ->assertJsonPath('data.document.pdf_settings.patient_address', 'Qd 10 Lt 05 - Planaltina-GO')
            ->assertJsonPath('data.clinic.address', 'QD 09 LOTE 10 LOJA 02/03 – Santa Rita – Planaltina-GO')
            ->assertJsonPath('data.clinic.phones', '(61) 3637-3733');

        // 2. Atestado Médico with rest days & CID
        $medicalCert = $this->postJson('/api/clinical-documents', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'atestado',
            'title' => 'Atestado Médico',
            'content' => 'Atesto para os devidos fins, que o(a) Sr.(a) Fernanda Souza...',
            'pdf_settings' => [
                'template' => 'atestado_medico',
                'attendance_date' => '2026-12-29',
                'attendance_time' => '10:30',
                'rest_days' => 3,
                'rest_days_text' => 'três',
                'authorize_cid' => true,
                'cid_code' => 'J06.9',
            ],
        ])->assertCreated()
            ->assertJsonPath('data.pdf_settings.rest_days', 3)
            ->assertJsonPath('data.pdf_settings.cid_code', 'J06.9');

        // RN-033: Issued document remains immutable on direct PUT
        $this->putJson("/api/clinical-documents/{$medicalCert->json('data.id')}", [
            'title' => 'Tentativa de edição direta',
        ])->assertUnprocessable();

        // 3. Atestado de Comparecimento
        $attendance = $this->postJson('/api/clinical-documents', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'atestado_comparecimento',
            'title' => 'Atestado de Comparecimento',
            'content' => 'Compareceu à consulta médica em 29/12/2026 no período Matutino.',
            'pdf_settings' => [
                'template' => 'atestado_comparecimento',
                'attendance_date' => '2026-12-29',
                'attendance_period' => 'Matutino',
            ],
        ])->assertCreated()
            ->assertJsonPath('data.type', 'atestado_comparecimento')
            ->assertJsonPath('data.pdf_settings.attendance_period', 'Matutino');

        $this->getJson("/api/clinical-documents/{$attendance->json('data.id')}/pdf-payload")
            ->assertOk()
            ->assertJsonPath('data.document.pdf_settings.attendance_period', 'Matutino')
            ->assertJsonMissingPath('data.document.pdf_settings.copies');

        // 4. Receituário Simples automatically includes 2-via defaults
        $simple = $this->postJson('/api/clinical-documents', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'receituario',
            'title' => 'Receituário Simples',
            'content' => '1. Dipirona 500mg — 1 comp. 6/6h se dor.',
        ])->assertCreated()
            ->assertJsonPath('data.pdf_settings.include_second_via', true)
            ->assertJsonPath('data.pdf_settings.copies', ['1ª VIA - FARMÁCIA', '2ª VIA - PACIENTE']);

        $this->getJson("/api/clinical-documents/{$simple->json('data.id')}/pdf-payload")
            ->assertOk()
            ->assertJsonPath('data.document.pdf_settings.include_second_via', true)
            ->assertJsonPath('data.document.pdf_settings.copies', ['1ª VIA - FARMÁCIA', '2ª VIA - PACIENTE']);

        // 5. Legacy prescription saved without include_second_via / copies still returns 2-via payload without mutating DB (RN-033)
        $legacy = \App\Models\ClinicalDocument::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'receituario',
            'title' => 'Receituário Legado',
            'content' => '1. Paracetamol 750mg — 8/8h.',
            'pdf_settings' => ['paper' => 'a4'],
            'issued_at' => now(),
            'created_by' => $doctorUser->id,
        ]);

        $this->getJson("/api/clinical-documents/{$legacy->id}/pdf-payload")
            ->assertOk()
            ->assertJsonPath('data.document.pdf_settings.include_second_via', true)
            ->assertJsonPath('data.document.pdf_settings.copies', ['1ª VIA - FARMÁCIA', '2ª VIA - PACIENTE']);

        // Verify RN-033: database row was NOT mutated when reading/reprinting
        $legacy->refresh();
        $this->assertSame(['paper' => 'a4'], $legacy->pdf_settings);
    }

    public function test_reviews_and_audited_corrections_preserve_before_and_after_snapshots(): void
    {
        $doctorUser = $this->createUserWithRole('medico');
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($doctorUser);

        $patient = Patient::create(['full_name' => 'Lucas Rocha', 'cpf' => '404.404.404-04']);
        $doctor = Doctor::create([
            'user_id' => $doctorUser->id,
            'full_name' => 'Dra. Helena Silva',
            'crm' => 'CRM-DF 77889',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        $visit = ClinicalVisit::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'visit_date' => '2026-12-25',
            'chief_complaint' => 'Cefaleia',
            'diagnosis' => 'Cefaleia tensional',
            'conduct' => 'Analgésico simples',
            'status' => 'finalizado',
        ]);

        // Direct update on finalized visit must fail with 422
        $this->putJson("/api/visits/{$visit->id}", [
            'diagnosis' => 'Enxaqueca',
        ])->assertUnprocessable();

        // Request review & request correction
        $review = $this->postJson('/api/reviews', [
            'reviewable_type' => 'visit',
            'reviewable_id' => $visit->id,
            'comments' => 'Revisar conduta final',
        ])->assertCreated();

        Sanctum::actingAs($admin);
        $this->patchJson("/api/reviews/{$review->json('data.id')}/decide", [
            'status' => 'correcao_solicitada',
            'comments' => 'Ajustar diagnóstico conforme exame físico',
        ])->assertOk()->assertJsonPath('data.status', 'correcao_solicitada');

        // Apply audited correction -> stores previous_snapshot AND new_snapshot before updating
        $correction = $this->postJson('/api/corrections', [
            'correctable_type' => 'visit',
            'correctable_id' => $visit->id,
            'reason' => 'Retificação diagnóstica após revisão clínica',
            'changes' => [
                'diagnosis' => 'Enxaqueca sem aura',
                'status' => 'finalizado',
            ],
            'apply_immediately' => true,
        ]);

        $correction
            ->assertCreated()
            ->assertJsonPath('data.previous_snapshot.diagnosis', 'Cefaleia tensional')
            ->assertJsonPath('data.new_snapshot.diagnosis', 'Enxaqueca sem aura');

        $this->assertEquals('Enxaqueca sem aura', $visit->fresh()->diagnosis);

        // Also test correction on issued ClinicalDocument
        $doc = ClinicalDocument::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'atestado',
            'title' => 'Atestado Médico',
            'content' => 'Afastamento de 1 dia.',
            'issued_at' => now(),
            'created_by' => $doctorUser->id,
        ]);

        $this->postJson('/api/corrections', [
            'correctable_type' => 'document',
            'correctable_id' => $doc->id,
            'reason' => 'Corrigir prazo de afastamento para 2 dias',
            'changes' => [
                'content' => 'Afastamento de 2 dias.',
            ],
        ])->assertCreated()
            ->assertJsonPath('data.previous_snapshot.content', 'Afastamento de 1 dia.')
            ->assertJsonPath('data.new_snapshot.content', 'Afastamento de 2 dias.');
    }

    public function test_quick_pin_setup_verify_and_password_recovery_flow(): void
    {
        $user = $this->createUserWithRole('recepcao', [
            'email' => 'recepcao.pin@calazans.med.br',
            'password' => 'senhaAntiga123',
        ]);

        Sanctum::actingAs($user);

        // Setup PIN
        $this->postJson('/api/auth/pin/setup', [
            'pin' => '4829',
        ])->assertOk()->assertJsonPath('data.has_quick_pin', true);

        // Wrong PIN fails with 422
        $this->postJson('/api/auth/pin/verify', [
            'pin' => '0000',
        ])->assertUnprocessable();

        // Correct PIN succeeds
        $this->postJson('/api/auth/pin/verify', [
            'pin' => '4829',
        ])->assertOk()->assertJsonPath('data.verified', true);

        // Forgot password generates token
        $forgot = $this->postJson('/api/auth/forgot-password', [
            'email' => 'recepcao.pin@calazans.med.br',
        ])->assertOk();

        $token = $forgot->json('data.dev_token');
        $this->assertNotEmpty($token);

        // Reset password updates password and allows login with new password
        $this->postJson('/api/auth/reset-password', [
            'email' => 'recepcao.pin@calazans.med.br',
            'token' => $token,
            'password' => 'novaSenha456',
        ])->assertOk();

        $this->postJson('/api/auth/login', [
            'email' => 'recepcao.pin@calazans.med.br',
            'password' => 'novaSenha456',
        ])->assertOk();
    }
}
