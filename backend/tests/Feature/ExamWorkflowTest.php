<?php

namespace Tests\Feature;

use App\Models\Doctor;
use App\Models\ExamResult;
use App\Models\Patient;
use App\Models\User;
use App\Services\ExamResultService;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ExamWorkflowTest extends TestCase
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

    public function test_exam_created_without_file_starts_in_analysis_and_becomes_available_after_result_upload(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $medico = $this->createUserWithRole('medico');
        $patientUser = $this->createUserWithRole('paciente', ['username' => 'dona.maria']);
        $otherPatientUser = $this->createUserWithRole('paciente', ['username' => 'seu.joao']);

        $patient = Patient::create([
            'user_id' => $patientUser->id,
            'full_name' => 'Dona Maria',
            'cpf' => '111.222.333-44',
        ]);
        $otherPatient = Patient::create([
            'user_id' => $otherPatientUser->id,
            'full_name' => 'Seu João',
            'cpf' => '555.666.777-88',
        ]);
        $doctor = Doctor::create([
            'full_name' => 'Dra. Julia Calazans',
            'crm' => 'CRM-DF 12345',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        // 1. Create exam request WITHOUT file (even if caller sends Disponível, must force "Em análise")
        $created = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassom',
            'title' => 'Ultrassom Abdominal Total',
            'exam_date' => '2026-12-26',
            'status' => 'Disponível',
            'notes' => 'Jejum de 8h realizado',
            'register_in_cash' => false,
        ])->assertCreated();

        $examId = (string) $created->json('data.id');
        $created
            ->assertJsonPath('data.status', 'Em análise')
            ->assertJsonPath('data.has_file', false)
            ->assertJsonPath('data.patient_username', 'dona.maria')
            ->assertJsonPath('data.patient_cpf', '111.222.333-44');

        // Another pending exam for another patient (to verify patient_id + status filtering)
        $this->postJson('/api/exams', [
            'patient_id' => $otherPatient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma Completo',
            'exam_date' => '2026-12-26',
            'register_in_cash' => false,
        ])->assertCreated()->assertJsonPath('data.status', 'Em análise');

        // 2. Filter pending exams by status + patient_id
        $this->getJson('/api/exams?status='.urlencode('Em análise'))
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->getJson('/api/exams?status='.urlencode('Em análise')."&patient_id={$patient->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $examId);

        // 3. Patient CANNOT see exam while still "Em análise"
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/exams/{$examId}/open")->assertForbidden();

        // Patient is blocked (403) from uploading results
        $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('hack.pdf', 100, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertForbidden();

        // 4. Medico uploads the report via POST /api/exams/{exam}/result => auto-promotes to "Disponível"
        Sanctum::actingAs($medico);
        $released = $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('laudo-abdome.pdf', 150, 'application/pdf'),
        ], ['Accept' => 'application/json']);

        $released
            ->assertOk()
            ->assertJsonPath('data.status', 'Disponível')
            ->assertJsonPath('data.has_file', true);

        $firstFilePath = ExamResult::findOrFail($examId)->file_path;
        $this->assertNotNull($firstFilePath);
        Storage::disk(ExamResultService::DISK)->assertExists($firstFilePath);

        // Pending filter for this patient now returns 0 (cache invalidated!)
        $this->getJson('/api/exams?status='.urlencode('Em análise')."&patient_id={$patient->id}")
            ->assertOk()
            ->assertJsonCount(0, 'data');

        // 5. Patient now sees the exam in the portal and gets a 60s signed URL
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $examId)
            ->assertJsonPath('data.0.status', 'Disponível');

        $this->getJson("/api/exams/{$examId}/open")
            ->assertOk()
            ->assertJsonPath('data.expires_in_seconds', 60);

        // 6. Replacing the report file deletes the previous file from private S3
        Sanctum::actingAs($recepcao);
        $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('laudo-revisado.pdf', 180, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertOk();

        $secondFilePath = ExamResult::findOrFail($examId)->file_path;
        $this->assertNotSame($firstFilePath, $secondFilePath);
        Storage::disk(ExamResultService::DISK)->assertMissing($firstFilePath);
        Storage::disk(ExamResultService::DISK)->assertExists($secondFilePath);
    }

    public function test_exam_created_with_immediate_file_defaults_to_available_for_patient(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $patientUser = $this->createUserWithRole('paciente');
        $patient = Patient::create([
            'user_id' => $patientUser->id,
            'full_name' => 'Paciente Imediato',
            'cpf' => '999.888.777-66',
        ]);

        Sanctum::actingAs($recepcao);
        $created = $this->post('/api/exams', [
            'patient_id' => $patient->id,
            'category' => 'Laboratorial',
            'title' => 'Glicemia de Jejum',
            'exam_date' => '2026-12-26',
            'register_in_cash' => false,
            'file' => UploadedFile::fake()->create('glicemia.pdf', 80, 'application/pdf'),
        ], ['Accept' => 'application/json']);

        $created
            ->assertCreated()
            ->assertJsonPath('data.status', 'Disponível')
            ->assertJsonPath('data.has_file', true);

        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.title', 'Glicemia de Jejum');
    }
}
