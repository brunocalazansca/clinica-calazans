<?php

namespace Tests\Feature;

use App\Models\ClinicalDocument;
use App\Models\ClinicalVisit;
use App\Models\Doctor;
use App\Models\ExamResult;
use App\Models\Patient;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ClinicalHistoryAccessTest extends TestCase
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

    public function test_doctor_only_sees_own_visits_exams_and_documents_in_patient_history_while_admin_and_recepcao_have_readonly_full_access(): void
    {
        $admin = $this->createUserWithRole('admin', ['name' => 'Gerente Admin']);
        $recepcao = $this->createUserWithRole('recepcao', ['name' => 'Ana Recepção']);
        $userBruno = $this->createUserWithRole('medico', ['name' => 'Dr. Bruno']);
        $userCarlos = $this->createUserWithRole('medico', ['name' => 'Dr. Carlos']);

        $doctorBruno = Doctor::create([
            'user_id' => $userBruno->id,
            'full_name' => 'Dr. Bruno',
            'crm' => '11111',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        $doctorCarlos = Doctor::create([
            'user_id' => $userCarlos->id,
            'full_name' => 'Dr. Carlos',
            'crm' => '22222',
            'specialty' => 'Urologia',
            'active' => true,
        ]);

        $patient = Patient::create([
            'full_name' => 'Anderson Calazans',
            'cpf' => '111.222.333-44',
        ]);

        // Records belonging to Dr. Bruno
        $visitBruno = ClinicalVisit::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctorBruno->id,
            'visit_date' => '2026-12-26',
            'chief_complaint' => 'Checkup geral',
            'diagnosis' => 'Saudável',
            'status' => 'rascunho',
        ]);
        ExamResult::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctorBruno->id,
            'uploaded_by' => $recepcao->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma Dr. Bruno',
            'exam_date' => '2026-12-26',
            'status' => 'Disponível',
        ]);
        ClinicalDocument::create([
            'visit_id' => $visitBruno->id,
            'patient_id' => $patient->id,
            'doctor_id' => $doctorBruno->id,
            'type' => 'receituario',
            'title' => 'Receita Dr. Bruno',
            'content' => 'Vitamina D',
            'issued_at' => now(),
            'created_by' => $userBruno->id,
        ]);

        // Records belonging to Dr. Carlos
        $visitCarlos = ClinicalVisit::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctorCarlos->id,
            'visit_date' => '2026-12-26',
            'chief_complaint' => 'Consulta urológica',
            'diagnosis' => 'Avaliação próstata',
            'status' => 'rascunho',
        ]);
        ExamResult::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctorCarlos->id,
            'uploaded_by' => $recepcao->id,
            'category' => 'Ultrassom',
            'title' => 'Ultrassom Dr. Carlos',
            'exam_date' => '2026-12-26',
            'status' => 'Disponível',
        ]);
        ClinicalDocument::create([
            'visit_id' => $visitCarlos->id,
            'patient_id' => $patient->id,
            'doctor_id' => $doctorCarlos->id,
            'type' => 'receituario',
            'title' => 'Receita Dr. Carlos',
            'content' => 'Medicação urológica',
            'issued_at' => now(),
            'created_by' => $userCarlos->id,
        ]);

        // 1. Dr. Bruno sees ONLY his own visit, exam, and document in patient history
        Sanctum::actingAs($userBruno);
        $this->getJson("/api/patients/{$patient->id}/clinical-history")
            ->assertOk()
            ->assertJsonCount(1, 'data.visits')
            ->assertJsonPath('data.visits.0.id', $visitBruno->id)
            ->assertJsonCount(1, 'data.exams')
            ->assertJsonPath('data.exams.0.title', 'Hemograma Dr. Bruno')
            ->assertJsonCount(1, 'data.documents')
            ->assertJsonPath('data.documents.0.title', 'Receita Dr. Bruno');

        // Dr. Bruno cannot view, edit, or delete Dr. Carlos's visit
        $this->getJson("/api/visits/{$visitCarlos->id}")->assertForbidden();
        $this->putJson("/api/visits/{$visitCarlos->id}", ['diagnosis' => 'Tentativa'])->assertForbidden();
        $this->deleteJson("/api/visits/{$visitCarlos->id}")->assertForbidden();

        // Dr. Bruno CAN edit his own draft visit
        $this->putJson("/api/visits/{$visitBruno->id}", ['diagnosis' => 'Revisado pelo Dr. Bruno'])
            ->assertOk()
            ->assertJsonPath('data.diagnosis', 'Revisado pelo Dr. Bruno');

        // Dr. Bruno sees ONLY his own documents on GET /api/clinical-documents
        $this->getJson('/api/clinical-documents')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'Receita Dr. Bruno');

        // 2. Admin sees ALL records (Dr. Bruno + Dr. Carlos) in patient history & documents, but CANNOT create/edit/delete
        Sanctum::actingAs($admin);
        $this->getJson("/api/patients/{$patient->id}/clinical-history")
            ->assertOk()
            ->assertJsonCount(2, 'data.visits')
            ->assertJsonCount(2, 'data.exams')
            ->assertJsonCount(2, 'data.documents');

        $this->getJson('/api/clinical-documents')
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->postJson('/api/clinical-documents', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctorBruno->id,
            'type' => 'receituario',
            'title' => 'Tentativa admin',
            'content' => 'Texto',
        ])->assertForbidden();

        $this->getJson("/api/visits/{$visitCarlos->id}")->assertOk();
        $this->postJson('/api/visits', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctorBruno->id,
            'chief_complaint' => 'Tentativa admin',
        ])->assertForbidden();
        $this->putJson("/api/visits/{$visitBruno->id}", ['diagnosis' => 'Tentativa admin'])->assertForbidden();
        $this->deleteJson("/api/visits/{$visitBruno->id}")->assertForbidden();

        // 3. Recepcao sees ALL records in patient history & documents, but CANNOT create/edit/delete
        Sanctum::actingAs($recepcao);
        $this->getJson("/api/patients/{$patient->id}/clinical-history")
            ->assertOk()
            ->assertJsonCount(2, 'data.visits')
            ->assertJsonCount(2, 'data.exams')
            ->assertJsonCount(2, 'data.documents');

        $this->getJson('/api/clinical-documents')
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->postJson('/api/clinical-documents', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctorBruno->id,
            'type' => 'receituario',
            'title' => 'Tentativa recepcao',
            'content' => 'Texto',
        ])->assertForbidden();

        $this->getJson("/api/visits/{$visitBruno->id}")->assertOk();
        $this->postJson('/api/visits', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctorBruno->id,
            'chief_complaint' => 'Tentativa recepcao',
        ])->assertForbidden();
        $this->putJson("/api/visits/{$visitBruno->id}", ['diagnosis' => 'Tentativa recepcao'])->assertForbidden();
        $this->deleteJson("/api/visits/{$visitBruno->id}")->assertForbidden();
    }
}
