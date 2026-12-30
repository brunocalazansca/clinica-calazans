<?php

namespace Tests\Feature;

use App\Models\CashClosing;
use App\Models\Doctor;
use App\Models\ExamCatalog;
use App\Models\ExamResult;
use App\Models\FinancialTransaction;
use App\Models\Patient;
use App\Models\QueueEntry;
use App\Models\User;
use App\Services\ExamResultService;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ExamQueueIntegrationTest extends TestCase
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

    public function test_exam_created_with_send_to_queue_true_creates_linked_queue_entry_with_correct_service_type(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $admin = $this->createUserWithRole('admin');
        $medico = $this->createUserWithRole('medico');
        $otherMedico = $this->createUserWithRole('medico');
        $patient = Patient::create([
            'full_name' => 'Mariana Queiroz',
            'cpf' => '123.123.123-01',
        ]);
        $doctor = Doctor::create([
            'user_id' => $medico->id,
            'full_name' => 'Dr. Ricardo Calazans',
            'crm' => 'CRM-DF 55441',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);
        Doctor::create([
            'user_id' => $otherMedico->id,
            'full_name' => 'Dra. Outro Médico',
            'crm' => 'CRM-DF 99001',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        // Prime queue cache before creating exams so we also assert cache invalidation
        $this->getJson('/api/queue')->assertOk()->assertJsonCount(0, 'data');

        $mappings = [
            ['category' => 'Laboratorial', 'title' => 'Hemograma Completo', 'expected_service' => 'laboratorial', 'expected_status' => 'Em análise', 'priority' => 'normal'],
            ['category' => 'Clínico', 'title' => 'Exame Clínico', 'expected_service' => 'clinico', 'expected_status' => 'Realizado', 'priority' => 'normal'],
            ['category' => 'Ultrassonografia', 'title' => 'USG Abdominal Total', 'expected_service' => 'ultrassom', 'expected_status' => 'Aguardando', 'priority' => 'prioritario'],
            ['category' => 'Ultrassom', 'title' => 'USG Tireoide', 'expected_service' => 'ultrassom', 'expected_status' => 'Aguardando', 'priority' => 'urgente'],
        ];

        foreach ($mappings as $item) {
            $res = $this->postJson('/api/exams', [
                'patient_id' => $patient->id,
                'doctor_id' => $doctor->id,
                'category' => $item['category'],
                'title' => $item['title'],
                'send_to_queue' => true,
                'queue_priority' => $item['priority'],
                'register_in_cash' => false,
            ])->assertCreated();

            $examId = (string) $res->json('data.id');
            $queueEntry = QueueEntry::where('exam_result_id', $examId)->first();

            $this->assertNotNull($queueEntry, "Expected QueueEntry for {$item['category']}");
            $this->assertSame($patient->id, $queueEntry->patient_id);
            if ($item['category'] === 'Laboratorial') {
                $this->assertNull($res->json('data.doctor_id'));
                $this->assertNull($queueEntry->doctor_id);
            } else {
                $this->assertSame($doctor->id, $queueEntry->doctor_id);
            }
            $this->assertSame($item['expected_service'], $queueEntry->service_type);
            $this->assertSame($item['priority'], $queueEntry->priority);
            $this->assertSame('aguardando', $queueEntry->status);
            $this->assertSame($recepcao->id, $queueEntry->created_by);
            $this->assertSame($queueEntry->id, $res->json('data.queue_entry_id'));
            $this->assertSame($item['expected_status'], $res->json('data.status'));
        }

        // 1. Técnico(a) de Laboratório (recepcao) sees Laboratorial + Clínico (NO ultrassom!)
        $labTechQueue = $this->getJson('/api/queue')->assertOk();
        $labTechQueue->assertJsonCount(2, 'data');
        $this->assertNotContains('ultrassom', collect($labTechQueue->json('data'))->pluck('service_type')->all());
        $this->assertContains('laboratorial', collect($labTechQueue->json('data'))->pluck('service_type')->all());

        // 2. Designated Médico sees ONLY their own Ultrassom + Clínico (NO laboratorial!)
        Sanctum::actingAs($medico);
        $doctorQueue = $this->getJson('/api/queue')->assertOk();
        $doctorQueue->assertJsonCount(3, 'data');
        $this->assertNotContains('laboratorial', collect($doctorQueue->json('data'))->pluck('service_type')->all());
        $first = $doctorQueue->json('data.0');
        $this->assertSame('urgente', $first['priority']);
        $this->assertNotNull($first['exam_result_id']);
        $this->assertSame('USG Tireoide', $first['exam_result']['title']);
        $this->assertSame('Ultrassom', $first['exam_result']['category']);
        $this->assertSame('Aguardando', $first['exam_result']['status']);
        $this->assertFalse($first['exam_result']['has_file']);

        // 3. Another non-designated Médico sees ZERO entries (cannot see another doctor's ultrassom or lab!)
        Sanctum::actingAs($otherMedico);
        $this->getJson('/api/queue')->assertOk()->assertJsonCount(0, 'data');

        // 4. Admin sees neither laboratorial nor ultrassom (only Clínico)
        Sanctum::actingAs($admin);
        $adminQueue = $this->getJson('/api/queue')->assertOk();
        $adminQueue->assertJsonCount(1, 'data');
        $this->assertSame(['clinico'], collect($adminQueue->json('data'))->pluck('service_type')->all());
    }

    public function test_clinical_exam_defaults_title_and_automatically_enters_queue(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $patient = Patient::create([
            'full_name' => 'Marcos Oliveira',
            'cpf' => '222.333.444-55',
        ]);
        $doctor = Doctor::create([
            'full_name' => 'Dr. Henrique Silva',
            'crm' => 'CRM-DF 88112',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        $res = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Clínico',
        ])->assertCreated()
            ->assertJsonPath('data.category', 'Clínico')
            ->assertJsonPath('data.title', 'Exame Clínico')
            ->assertJsonPath('data.status', 'Realizado');

        $queueId = (string) $res->json('data.queue_entry_id');
        $this->assertNotEmpty($queueId);

        $this->getJson('/api/queue')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $queueId)
            ->assertJsonPath('data.0.service_type', 'clinico')
            ->assertJsonPath('data.0.status', 'aguardando')
            ->assertJsonPath('data.0.exam_result.category', 'Clínico')
            ->assertJsonPath('data.0.exam_result.title', 'Exame Clínico');
    }

    public function test_exam_created_with_send_to_queue_false_or_with_file_by_default_does_not_create_queue_entry(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $patient = Patient::create([
            'full_name' => 'Lucas Pereira',
            'cpf' => '456.456.456-02',
        ]);
        $doctor = Doctor::create([
            'full_name' => 'Dra. Beatriz Nunes',
            'crm' => 'CRM-DF 99881',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        // 1. Explicit send_to_queue = false (no file) -> no queue entry
        $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'Glicemia Jejum',
            'send_to_queue' => false,
            'register_in_cash' => false,
        ])->assertCreated()
            ->assertJsonPath('data.status', 'Em análise')
            ->assertJsonPath('data.queue_entry_id', null);

        $this->assertSame(0, QueueEntry::count());

        // 2. With attached file and omitted send_to_queue -> defaults to false (no queue entry), status Disponível
        $this->post('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassonografia',
            'title' => 'USG Pélvica',
            'register_in_cash' => false,
            'file' => UploadedFile::fake()->create('laudo-pelvica.pdf', 120, 'application/pdf'),
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'Disponível')
            ->assertJsonPath('data.has_file', true)
            ->assertJsonPath('data.queue_entry_id', null);

        $this->assertSame(0, QueueEntry::count());
    }

    public function test_finalizing_linked_queue_entries_respects_category_status_machine(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $medico = $this->createUserWithRole('medico');
        $patientUser = $this->createUserWithRole('paciente', ['username' => 'carla.mendes']);
        $patient = Patient::create([
            'user_id' => $patientUser->id,
            'full_name' => 'Carla Mendes',
            'cpf' => '789.789.789-03',
        ]);
        $doctor = Doctor::create([
            'user_id' => $medico->id,
            'full_name' => 'Dr. Fernando Souza',
            'crm' => 'CRM-DF 33221',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        // 1. Create Laboratorial exam without file -> starts as "Em análise"
        $labExamRes = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma Completo',
            'register_in_cash' => false,
        ])->assertCreated()
            ->assertJsonPath('data.status', 'Em análise');

        $labExamId = (string) $labExamRes->json('data.id');
        $labQueueId = (string) $labExamRes->json('data.queue_entry_id');

        // Create Ultrassonografia exam without file -> starts as "Aguardando"
        $usgExamRes = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassonografia',
            'title' => 'Ultrassonografia Obstétrica',
            'register_in_cash' => false,
        ])->assertCreated()
            ->assertJsonPath('data.status', 'Aguardando');

        $usgExamId = (string) $usgExamRes->json('data.id');
        $usgQueueId = (string) $usgExamRes->json('data.queue_entry_id');

        // 2. Finalize Laboratorial queue entry WITHOUT file -> stays "Em análise" (RN-012)
        $this->patchJson("/api/queue/{$labQueueId}/status", [
            'status' => 'finalizado',
        ])->assertOk()
            ->assertJsonPath('data.status', 'finalizado')
            ->assertJsonPath('data.exam_result.status', 'Em análise')
            ->assertJsonPath('data.exam_result.has_file', false);

        $this->assertSame('Em análise', ExamResult::findOrFail($labExamId)->status);

        // Finalize Ultrassonografia queue entry WITHOUT file as designated medico -> transitions "Aguardando" -> "Realizado"
        Sanctum::actingAs($medico);
        $finishedUsg = $this->patchJson("/api/queue/{$usgQueueId}/status", [
            'status' => 'finalizado',
        ])->assertOk();

        $finishedUsg
            ->assertJsonPath('data.status', 'finalizado')
            ->assertJsonPath('data.exam_result_id', $usgExamId)
            ->assertJsonPath('data.exam_result.status', 'Realizado')
            ->assertJsonPath('data.exam_result.has_file', false);
        $this->assertNotNull($finishedUsg->json('data.finished_at'));

        // Pending list ("Lançar Resultados") returns ONLY Laboratorial "Em análise"
        Sanctum::actingAs($recepcao);
        $this->getJson('/api/exams?status='.urlencode('Em análise'))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $labExamId);

        // Patient portal hides Laboratorial "Em análise" and shows Ultrassom "Realizado" (has_file = false)
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $usgExamId)
            ->assertJsonPath('data.0.status', 'Realizado')
            ->assertJsonPath('data.0.has_file', false);

        // 3. Attach reports via POST /api/exams/{exam}/result -> Laboratorial => Entregue, Ultrassom => Disponível
        Sanctum::actingAs($medico);
        $this->post("/api/exams/{$labExamId}/result", [
            'file' => UploadedFile::fake()->create('hemograma.pdf', 180, 'application/pdf'),
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.status', 'Entregue')
            ->assertJsonPath('data.has_file', true);

        $this->post("/api/exams/{$usgExamId}/result", [
            'file' => UploadedFile::fake()->create('laudo-obstetrica.pdf', 200, 'application/pdf'),
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.status', 'Disponível')
            ->assertJsonPath('data.has_file', true);

        $usgExam = ExamResult::findOrFail($usgExamId);
        $this->assertNotNull($usgExam->released_at);
        Storage::disk(ExamResultService::DISK)->assertExists((string) $usgExam->file_path);

        // No pending exams left
        $this->getJson('/api/exams?status='.urlencode('Em análise'))->assertOk()->assertJsonCount(0, 'data');

        // Patient sees both Entregue and Enviado in portal
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_finalizing_clinical_visit_linked_to_queue_exam_keeps_ultrassom_as_realizado(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $medico = $this->createUserWithRole('medico');
        $patient = Patient::create([
            'full_name' => 'Patrícia Alves',
            'cpf' => '111.333.555-77',
        ]);
        $doctor = Doctor::create([
            'user_id' => $medico->id,
            'full_name' => 'Dra. Julia Calazans',
            'crm' => 'CRM-GO 12123',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);
        $examRes = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassonografia',
            'title' => 'Ultrassonografia das Mamas',
            'register_in_cash' => false,
        ])->assertCreated();

        $examId = (string) $examRes->json('data.id');
        $queueId = (string) $examRes->json('data.queue_entry_id');
        $this->assertSame('Aguardando', ExamResult::findOrFail($examId)->status);

        Sanctum::actingAs($medico);
        $this->postJson('/api/visits', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'queue_entry_id' => $queueId,
            'visit_date' => '2026-12-29',
            'chief_complaint' => 'Avaliação de rotina',
            'status' => 'finalizado',
        ])->assertCreated();

        $this->assertSame('finalizado', QueueEntry::findOrFail($queueId)->status);
        $exam = ExamResult::findOrFail($examId);
        $this->assertSame('Realizado', $exam->status);
        $this->assertNull($exam->released_at);
    }

    public function test_finalizing_linked_queue_entry_with_file_attaches_and_sends_atomically(): void
    {
        Storage::fake(ExamResultService::DISK);

        $medico = $this->createUserWithRole('medico');
        $recepcao = $this->createUserWithRole('recepcao');
        $patient = Patient::create([
            'full_name' => 'Eduardo Gomes',
            'cpf' => '321.321.321-04',
        ]);
        $doctor = Doctor::create([
            'user_id' => $medico->id,
            'full_name' => 'Dr. Paulo Lima',
            'crm' => 'CRM-DF 77112',
            'specialty' => 'Radiologia',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);
        $examRes = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassonografia',
            'title' => 'USG Mama Bilateral',
            'send_to_queue' => true,
            'register_in_cash' => false,
        ])->assertCreated();

        $examId = (string) $examRes->json('data.id');
        $queueId = (string) $examRes->json('data.queue_entry_id');

        Sanctum::actingAs($medico);
        $finalized = $this->post("/api/queue/{$queueId}/status", [
            '_method' => 'PATCH',
            'status' => 'finalizado',
            'file' => UploadedFile::fake()->create('usg-mama.pdf', 150, 'application/pdf'),
        ], ['Accept' => 'application/json']);

        $finalized
            ->assertOk()
            ->assertJsonPath('data.status', 'finalizado')
            ->assertJsonPath('data.exam_result.status', 'Disponível')
            ->assertJsonPath('data.exam_result.has_file', true);

        $exam = ExamResult::findOrFail($examId);
        $this->assertSame('Disponível', $exam->status);
        $this->assertNotNull($exam->released_at);
        Storage::disk(ExamResultService::DISK)->assertExists((string) $exam->file_path);
    }

    public function test_removing_queue_entry_deletes_entry_and_reverses_linked_financial_transactions(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $medico = $this->createUserWithRole('medico');
        $patient = Patient::create([
            'full_name' => 'Fernanda Rocha',
            'cpf' => '888.777.666-55',
        ]);
        $doctor = Doctor::create([
            'user_id' => $medico->id,
            'full_name' => 'Dr. Anderson Calazans',
            'crm' => 'CRM-GO 12345',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);
        $hemograma = ExamCatalog::create([
            'name' => 'Hemograma',
            'financial_category' => 'Laboratorial',
            'price_cash' => 25.00,
            'price_cash_bundle' => 15.00,
            'price_card' => 28.00,
            'price_card_bundle' => 18.00,
            'active' => true,
        ]);
        $glicemia = ExamCatalog::create([
            'name' => 'Glicemia Jejum',
            'financial_category' => 'Laboratorial',
            'price_cash' => 30.00,
            'price_cash_bundle' => 15.00,
            'price_card' => 32.00,
            'price_card_bundle' => 18.00,
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        // Create bundled lab exam -> auto-creates queue entry + 2 financial transactions totaling R$ 30,00
        $created = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma · Glicemia Jejum',
            'exam_catalog_ids' => [$hemograma->id, $glicemia->id],
            'payment_method' => 'Dinheiro',
            'transaction_date' => '2026-12-29',
            'send_to_queue' => true,
        ])->assertCreated();

        $examId = (string) $created->json('data.id');
        $queueId = (string) $created->json('data.queue_entry_id');

        // Prime caches before removal
        $this->getJson('/api/queue')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/finance/transactions?date=2026-12-29')->assertOk()->assertJsonCount(2, 'data');

        // Medico is blocked from deleting queue entries / reversing finance
        Sanctum::actingAs($medico);
        $this->deleteJson("/api/queue/{$queueId}")->assertForbidden();
        $this->assertSame(1, QueueEntry::count());
        $this->assertSame(2, FinancialTransaction::where('exam_result_id', $examId)->count());

        // Recepcao removes patient from queue -> queue entry + both financial transactions removed
        Sanctum::actingAs($recepcao);
        $this->deleteJson("/api/queue/{$queueId}")
            ->assertOk()
            ->assertJsonPath('data.id', $queueId)
            ->assertJsonPath('data.removed_financial_count', 2)
            ->assertJsonPath('data.removed_financial_total', 30);

        $this->assertSame(0, QueueEntry::count());
        $this->assertSame(0, FinancialTransaction::where('exam_result_id', $examId)->count());

        // Queue and finance API caches must reflect removal immediately
        $this->getJson('/api/queue')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/finance/transactions?date=2026-12-29')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_removing_queue_entry_is_blocked_when_cash_for_transaction_date_is_closed(): void
    {
        Storage::fake(ExamResultService::DISK);

        $admin = $this->createUserWithRole('admin');
        $patient = Patient::create([
            'full_name' => 'Gabriel Lima',
            'cpf' => '999.888.777-66',
        ]);
        $usg = ExamCatalog::create([
            'name' => 'Ultrassonografia das Mamas',
            'financial_category' => 'Ultrassonografia',
            'price_cash' => 160.00,
            'price_card' => 180.00,
            'active' => true,
        ]);

        Sanctum::actingAs($admin);

        $created = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'category' => 'Ultrassonografia',
            'title' => 'Ultrassonografia das Mamas',
            'exam_catalog_ids' => [$usg->id],
            'payment_method' => 'Dinheiro',
            'transaction_date' => '2026-12-29',
            'send_to_queue' => true,
        ])->assertCreated();

        $examId = (string) $created->json('data.id');
        $queueId = (string) $created->json('data.queue_entry_id');

        CashClosing::create([
            'closing_date' => '2026-12-29',
            'closed_by_user_id' => $admin->id,
            'closed_by_name' => $admin->name,
            'system_total_cash' => 160,
            'system_total_card' => 0,
            'declared_cash' => 160,
            'declared_card' => 0,
            'total_laboratorial' => 0,
            'total_clinico' => 0,
            'total_imagem' => 160,
        ]);

        $this->deleteJson("/api/queue/{$queueId}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['transaction_date']);

        $this->assertSame(1, QueueEntry::where('id', $queueId)->count());
        $this->assertSame(1, FinancialTransaction::where('exam_result_id', $examId)->count());
    }

    public function test_only_lab_technician_can_call_laboratorial_patient_in_queue(): void
    {
        Storage::fake(ExamResultService::DISK);

        $admin = $this->createUserWithRole('admin');
        $medico = $this->createUserWithRole('medico');
        $labTech = $this->createUserWithRole('recepcao');

        $patient = Patient::create([
            'full_name' => 'Paciente Coleta',
            'cpf' => '123.456.789-99',
        ]);
        $doctor = Doctor::create([
            'user_id' => $medico->id,
            'full_name' => 'Dr. Anderson Calazans',
            'crm' => 'CRM-GO 12345',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        Sanctum::actingAs($labTech);
        $labExam = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma Completo',
            'send_to_queue' => true,
            'queue_priority' => 'urgente',
            'register_in_cash' => false,
        ])->assertCreated();

        $labQueueId = (string) $labExam->json('data.queue_entry_id');

        // Medico is blocked (403) from calling a laboratorial patient and call-next skips it
        Sanctum::actingAs($medico);
        $this->patchJson("/api/queue/{$labQueueId}/status", [
            'status' => 'chamado',
        ])->assertForbidden();
        $this->patchJson("/api/queue/{$labQueueId}/status", [
            'status' => 'em_atendimento',
        ])->assertForbidden();
        $this->postJson('/api/queue/call-next')->assertUnprocessable();

        // Admin is also blocked (403) from calling a laboratorial patient
        Sanctum::actingAs($admin);
        $this->patchJson("/api/queue/{$labQueueId}/status", [
            'status' => 'chamado',
        ])->assertForbidden();
        $this->postJson('/api/queue/call-next')->assertUnprocessable();

        // Técnico(a) de Laboratório (role recepcao) CAN call the laboratorial patient via call-next
        Sanctum::actingAs($labTech);
        $this->postJson('/api/queue/call-next')
            ->assertOk()
            ->assertJsonPath('data.id', $labQueueId)
            ->assertJsonPath('data.status', 'chamado');
    }

    public function test_only_designated_doctor_can_see_and_confirm_ultrasound_in_queue(): void
    {
        Storage::fake(ExamResultService::DISK);

        $admin = $this->createUserWithRole('admin');
        $labTech = $this->createUserWithRole('recepcao');
        $designatedMedico = $this->createUserWithRole('medico');
        $otherMedico = $this->createUserWithRole('medico');

        $patient = Patient::create([
            'full_name' => 'Paciente USG',
            'cpf' => '555.666.777-88',
        ]);
        $designatedDoctor = Doctor::create([
            'user_id' => $designatedMedico->id,
            'full_name' => 'Dra. Julia Calazans',
            'crm' => 'CRM-GO 12123',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);
        Doctor::create([
            'user_id' => $otherMedico->id,
            'full_name' => 'Dr. Anderson Calazans',
            'crm' => 'CRM-GO 98765',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        Sanctum::actingAs($labTech);
        $usg = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $designatedDoctor->id,
            'category' => 'Ultrassonografia',
            'title' => 'Ultrassonografia das Mamas',
            'send_to_queue' => true,
            'register_in_cash' => false,
        ])->assertCreated();

        $usgQueueId = (string) $usg->json('data.queue_entry_id');

        // Lab tech, Admin, and non-designated doctor do NOT see it and get 403 if attempting to update status
        foreach ([$labTech, $admin, $otherMedico] as $unauthorizedUser) {
            Sanctum::actingAs($unauthorizedUser);
            $this->getJson('/api/queue')->assertOk()->assertJsonCount(0, 'data');
            $this->patchJson("/api/queue/{$usgQueueId}/status", [
                'status' => 'finalizado',
            ])->assertForbidden();
        }

        // Designated doctor sees it and confirms attendance -> exam becomes Realizado
        Sanctum::actingAs($designatedMedico);
        $this->getJson('/api/queue')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $usgQueueId);

        $this->patchJson("/api/queue/{$usgQueueId}/status", [
            'status' => 'finalizado',
        ])->assertOk()
            ->assertJsonPath('data.status', 'finalizado')
            ->assertJsonPath('data.exam_result.status', 'Realizado');
    }
}
