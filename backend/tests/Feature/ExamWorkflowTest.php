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
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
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

    public function test_migration_converts_legacy_disponivel_statuses_by_category_preserving_timestamps_and_file_path(): void
    {
        $staff = $this->createUserWithRole('recepcao');
        $patient = Patient::create([
            'full_name' => 'Paciente Migração',
            'cpf' => '100.200.300-40',
        ]);

        $labId = (string) Str::uuid();
        $usgId = (string) Str::uuid();
        $legacyEndoId = (string) Str::uuid();
        $legacyColonoId = (string) Str::uuid();

        $releasedAt = '2026-12-20 10:15:00';
        $deliveredAt = '2026-12-20 10:16:00';
        $viewedAt = '2026-12-20 11:00:00';
        $downloadedAt = '2026-12-20 11:05:00';

        DB::table('exam_results')->insert([
            [
                'id' => $labId,
                'patient_id' => $patient->id,
                'uploaded_by' => $staff->id,
                'category' => 'Laboratorial',
                'title' => 'Hemograma Legado',
                'exam_date' => '2026-12-20',
                'file_path' => 'p1/hemograma.pdf',
                'status' => 'Disponível',
                'released_at' => $releasedAt,
                'delivered_at' => $deliveredAt,
                'viewed_at' => $viewedAt,
                'downloaded_at' => $downloadedAt,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => $usgId,
                'patient_id' => $patient->id,
                'uploaded_by' => $staff->id,
                'category' => 'Ultrassom',
                'title' => 'USG Legado',
                'exam_date' => '2026-12-20',
                'file_path' => 'p1/usg.pdf',
                'status' => 'Disponível',
                'released_at' => $releasedAt,
                'delivered_at' => null,
                'viewed_at' => $viewedAt,
                'downloaded_at' => null,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => $legacyEndoId,
                'patient_id' => $patient->id,
                'uploaded_by' => $staff->id,
                'category' => 'Endoscopia',
                'title' => 'Endoscopia Histórica',
                'exam_date' => '2026-12-19',
                'file_path' => 'p1/endo.pdf',
                'status' => 'Disponível',
                'released_at' => $releasedAt,
                'delivered_at' => null,
                'viewed_at' => null,
                'downloaded_at' => null,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'id' => $legacyColonoId,
                'patient_id' => $patient->id,
                'uploaded_by' => $staff->id,
                'category' => 'Colonoscopia',
                'title' => 'Colonoscopia Histórica',
                'exam_date' => '2026-12-18',
                'file_path' => 'p1/colono.pdf',
                'status' => 'Disponível',
                'released_at' => $releasedAt,
                'delivered_at' => null,
                'viewed_at' => null,
                'downloaded_at' => null,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);

        $migration1 = require database_path('migrations/2026_12_29_060000_normalize_exam_result_statuses.php');
        $migration1->up();
        $migration2 = require database_path('migrations/2026_12_30_000000_add_aguardando_and_disponivel_to_exam_results_status.php');
        $migration2->up();

        $lab = DB::table('exam_results')->where('id', $labId)->first();
        $this->assertSame('Entregue', $lab->status);
        $this->assertSame('p1/hemograma.pdf', $lab->file_path);
        $this->assertSame($releasedAt, $lab->released_at);
        $this->assertSame($deliveredAt, $lab->delivered_at);
        $this->assertSame($viewedAt, $lab->viewed_at);
        $this->assertSame($downloadedAt, $lab->downloaded_at);

        $usg = DB::table('exam_results')->where('id', $usgId)->first();
        $this->assertSame('Disponível', $usg->status);
        $this->assertSame('p1/usg.pdf', $usg->file_path);
        $this->assertSame($releasedAt, $usg->released_at);
        $this->assertSame($viewedAt, $usg->viewed_at);

        $endo = DB::table('exam_results')->where('id', $legacyEndoId)->first();
        $this->assertSame('Disponível', $endo->status);
        $this->assertSame('Endoscopia', $endo->category);
        $this->assertSame('p1/endo.pdf', $endo->file_path);
        $this->assertSame($releasedAt, $endo->released_at);

        $colono = DB::table('exam_results')->where('id', $legacyColonoId)->first();
        $this->assertSame('Disponível', $colono->status);
        $this->assertSame('Colonoscopia', $colono->category);
        $this->assertSame('p1/colono.pdf', $colono->file_path);
        $this->assertSame($releasedAt, $colono->released_at);
    }

    public function test_endoscopia_and_colonoscopia_are_rejected_with_422_on_new_records_and_updates_while_legacy_rows_stay_readable(): void
    {
        $admin = $this->createUserWithRole('admin');
        $patient = Patient::create([
            'full_name' => 'Paciente Restrição',
            'cpf' => '200.300.400-50',
        ]);
        $doctor = Doctor::create([
            'full_name' => 'Dr. Anderson Calazans',
            'crm' => 'CRM-GO 12345',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        Sanctum::actingAs($admin);

        // 1. POST /api/exams rejects Endoscopia and Colonoscopia with 422
        foreach (['Endoscopia', 'Colonoscopia'] as $blockedCategory) {
            $this->postJson('/api/exams', [
                'patient_id' => $patient->id,
                'doctor_id' => $doctor->id,
                'category' => $blockedCategory,
                'title' => "{$blockedCategory} Teste",
                'register_in_cash' => false,
            ])->assertUnprocessable()->assertJsonValidationErrors(['category']);
        }

        // 2. POST /api/schedules/appointments & doctor-schedules reject Endoscopia / Colonoscopia with 422
        foreach (['Endoscopia', 'Colonoscopia'] as $blockedType) {
            $this->postJson('/api/schedules/appointments', [
                'patient_id' => $patient->id,
                'doctor_id' => $doctor->id,
                'scheduled_date' => '2026-12-30',
                'scheduled_time' => '09:00',
                'exam_or_consult_type' => $blockedType,
            ])->assertUnprocessable()->assertJsonValidationErrors(['exam_or_consult_type']);

            $this->postJson('/api/schedules/doctor-schedules', [
                'doctor_id' => $doctor->id,
                'day_of_week' => 1,
                'start_time' => '08:00',
                'end_time' => '12:00',
                'service_type' => $blockedType,
            ])->assertUnprocessable()->assertJsonValidationErrors(['service_type']);
        }

        // 3. Updating an active exam to Endoscopia/Colonoscopia is blocked with 422
        $labExam = ExamResult::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'uploaded_by' => $admin->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma',
            'exam_date' => '2026-12-29',
            'status' => 'Em análise',
        ]);

        $this->putJson("/api/exams/{$labExam->id}", [
            'category' => 'Endoscopia',
        ])->assertUnprocessable()->assertJsonValidationErrors(['category']);

        // 4. Existing legacy Endoscopia record stays readable and can edit non-category fields
        $legacyEndo = ExamResult::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'uploaded_by' => $admin->id,
            'category' => 'Endoscopia',
            'title' => 'Endoscopia Antiga',
            'exam_date' => '2026-11-10',
            'status' => 'Realizado',
        ]);

        $this->getJson("/api/exams/{$legacyEndo->id}")
            ->assertOk()
            ->assertJsonPath('data.category', 'Endoscopia');

        $this->putJson("/api/exams/{$legacyEndo->id}", [
            'notes' => 'Observação histórica preservada',
        ])->assertOk()->assertJsonPath('data.notes', 'Observação histórica preservada');

        // Switching legacy Endoscopia to Colonoscopia is still blocked with 422
        $this->putJson("/api/exams/{$legacyEndo->id}", [
            'category' => 'Colonoscopia',
        ])->assertUnprocessable()->assertJsonValidationErrors(['category']);

        // 5. Clinical document type "encaminhamento" remains fully active for partner referrals
        $medicoUser = $this->createUserWithRole('medico');
        $doctor->update(['user_id' => $medicoUser->id]);
        Sanctum::actingAs($medicoUser);

        $this->postJson('/api/clinical-documents', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'encaminhamento',
            'title' => 'Encaminhamento para Endoscopia Digestiva Alta',
            'content' => 'Encaminho paciente para realização de Endoscopia Digestiva Alta em clínica parceira.',
        ])->assertCreated()->assertJsonPath('data.type', 'encaminhamento');
    }

    public function test_laboratorial_without_file_starts_in_analysis_and_promotes_to_entregue_on_upload(): void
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
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        // Invalid status "Enviado" is rejected with 422
        $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma Inválido',
            'status' => 'Enviado',
            'register_in_cash' => false,
        ])->assertUnprocessable()->assertJsonValidationErrors(['status']);

        // 1. Laboratorial WITHOUT file -> always server-derived as "Em análise"
        $created = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma Completo',
            'exam_date' => '2026-12-26',
            'status' => 'Entregue',
            'notes' => 'Jejum de 8h realizado',
            'register_in_cash' => false,
        ])->assertCreated();

        $examId = (string) $created->json('data.id');
        $created
            ->assertJsonPath('data.status', 'Em análise')
            ->assertJsonPath('data.has_file', false)
            ->assertJsonPath('data.patient_username', 'dona.maria')
            ->assertJsonPath('data.patient_cpf', '111.222.333-44');

        // Another pending lab exam for another patient
        $this->postJson('/api/exams', [
            'patient_id' => $otherPatient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'Glicemia Jejum',
            'exam_date' => '2026-12-26',
            'register_in_cash' => false,
        ])->assertCreated()->assertJsonPath('data.status', 'Em análise');

        // 2. Filter pending exams ("Lançar Resultados") strictly by status=Em análise
        $this->getJson('/api/exams?status='.urlencode('Em análise'))
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->getJson('/api/exams?status='.urlencode('Em análise')."&patient_id={$patient->id}")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $examId);

        // 3. Patient CANNOT see or open exam while still "Em análise"
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/exams/{$examId}/open")->assertForbidden();

        // Patient is blocked (403) from uploading results
        $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('hack.pdf', 100, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertForbidden();

        // 4. Medico uploads report via POST /api/exams/{exam}/result -> promotes to "Entregue"
        Sanctum::actingAs($medico);
        $released = $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('hemograma.pdf', 150, 'application/pdf'),
        ], ['Accept' => 'application/json']);

        $released
            ->assertOk()
            ->assertJsonPath('data.status', 'Entregue')
            ->assertJsonPath('data.has_file', true);

        $firstFilePath = ExamResult::findOrFail($examId)->file_path;
        $this->assertNotNull($firstFilePath);
        Storage::disk(ExamResultService::DISK)->assertExists($firstFilePath);

        // Pending filter for this patient now returns 0
        $this->getJson('/api/exams?status='.urlencode('Em análise')."&patient_id={$patient->id}")
            ->assertOk()
            ->assertJsonCount(0, 'data');

        // 5. Patient now sees the exam in the portal and gets a 60s signed URL
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $examId)
            ->assertJsonPath('data.0.status', 'Entregue');

        $this->getJson("/api/exams/{$examId}/open?download=1")
            ->assertOk()
            ->assertJsonPath('data.expires_in_seconds', 60);

        $exam = ExamResult::findOrFail($examId);
        $this->assertNotNull($exam->viewed_at);
        $this->assertNotNull($exam->delivered_at);
        $this->assertNotNull($exam->downloaded_at);

        // 6. Replacing the report file deletes the previous file from private S3
        Sanctum::actingAs($recepcao);
        $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('hemograma-revisado.pdf', 180, 'application/pdf'),
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.status', 'Entregue');

        $secondFilePath = ExamResult::findOrFail($examId)->file_path;
        $this->assertNotSame($firstFilePath, $secondFilePath);
        Storage::disk(ExamResultService::DISK)->assertMissing($firstFilePath);
        Storage::disk(ExamResultService::DISK)->assertExists($secondFilePath);
    }

    public function test_ultrassom_starts_aguardando_becomes_realizado_on_confirmation_and_disponivel_on_upload(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $medico = $this->createUserWithRole('medico');
        $patientUser = $this->createUserWithRole('paciente', ['username' => 'ana.usg']);

        $patient = Patient::create([
            'user_id' => $patientUser->id,
            'full_name' => 'Ana Ultrassom',
            'cpf' => '333.444.555-66',
        ]);
        $doctor = Doctor::create([
            'user_id' => $medico->id,
            'full_name' => 'Dra. Julia Calazans',
            'crm' => 'CRM-GO 12123',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        // 1. Ultrassom WITHOUT file -> server derives "Aguardando", released_at null, has_file false
        $created = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassom',
            'title' => 'Ultrassom Abdominal Total',
            'exam_date' => '2026-12-29',
            'register_in_cash' => false,
        ])->assertCreated();

        $examId = (string) $created->json('data.id');
        $queueId = (string) $created->json('data.queue_entry_id');
        $created
            ->assertJsonPath('data.status', 'Aguardando')
            ->assertJsonPath('data.has_file', false)
            ->assertJsonPath('data.released_at', null);

        // Does NOT appear in pending ("Lançar Resultados")
        $this->getJson('/api/exams?status='.urlencode('Em análise'))
            ->assertOk()
            ->assertJsonCount(0, 'data');

        // Patient portal hides "Aguardando" until attendance is confirmed
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/exams/{$examId}/open")->assertForbidden();

        // 2. Designated doctor confirms attendance in Queue -> finalized and exam transitions Aguardando -> Realizado
        Sanctum::actingAs($medico);
        $this->patchJson("/api/queue/{$queueId}/status", [
            'status' => 'finalizado',
        ])->assertOk()
            ->assertJsonPath('data.status', 'finalizado')
            ->assertJsonPath('data.exam_result.status', 'Realizado');

        // "Solicitações / Exames" (exclude_status=Realizado) must hide Realizado;
        // "Lançar Resultados" (status=Em análise,Realizado) must include Realizado.
        Sanctum::actingAs($recepcao);
        $this->getJson('/api/exams?exclude_status=Realizado')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->getJson('/api/exams?status='.urlencode('Em análise,Realizado'))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $examId)
            ->assertJsonPath('data.0.status', 'Realizado');

        // Patient portal now lists "Realizado" with has_file=false, and GET /open returns 422 without calling S3
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $examId)
            ->assertJsonPath('data.0.status', 'Realizado')
            ->assertJsonPath('data.0.has_file', false);

        $this->getJson("/api/exams/{$examId}/open")
            ->assertUnprocessable()
            ->assertJsonPath('errors.file_path.0', 'Este exame foi realizado e entregue presencialmente; não há arquivo digital anexado.');

        // 3. Subsequent file upload promotes Ultrassom to "Disponível" with released_at populated
        Sanctum::actingAs($medico);
        $uploaded = $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('laudo-usg.pdf', 140, 'application/pdf'),
        ], ['Accept' => 'application/json']);

        $uploaded
            ->assertOk()
            ->assertJsonPath('data.status', 'Disponível')
            ->assertJsonPath('data.has_file', true);
        $this->assertNotNull($uploaded->json('data.released_at'));

        // Patient can now open/download the "Disponível" ultrasound report
        Sanctum::actingAs($patientUser);
        $this->getJson("/api/exams/{$examId}/open?download=1")
            ->assertOk()
            ->assertJsonPath('data.expires_in_seconds', 60);
    }

    public function test_invalid_manual_status_transitions_and_open_without_file_return_422(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $patient = Patient::create([
            'full_name' => 'Paciente Validação',
            'cpf' => '777.888.999-00',
        ]);

        Sanctum::actingAs($recepcao);

        $labNoFile = ExamResult::create([
            'patient_id' => $patient->id,
            'uploaded_by' => $recepcao->id,
            'category' => 'Laboratorial',
            'title' => 'TSH',
            'exam_date' => '2026-12-29',
            'status' => 'Em análise',
        ]);

        $usgNoFile = ExamResult::create([
            'patient_id' => $patient->id,
            'uploaded_by' => $recepcao->id,
            'category' => 'Ultrassonografia',
            'title' => 'USG Tireoide',
            'exam_date' => '2026-12-29',
            'status' => 'Aguardando',
        ]);

        // Laboratorial cannot become Entregue without file_path
        $this->putJson("/api/exams/{$labNoFile->id}", ['status' => 'Entregue'])
            ->assertUnprocessable()->assertJsonValidationErrors(['status']);

        // Laboratorial cannot use Aguardando, Realizado or Disponível
        $this->putJson("/api/exams/{$labNoFile->id}", ['status' => 'Aguardando'])
            ->assertUnprocessable()->assertJsonValidationErrors(['status']);
        $this->putJson("/api/exams/{$labNoFile->id}", ['status' => 'Realizado'])
            ->assertUnprocessable()->assertJsonValidationErrors(['status']);
        $this->putJson("/api/exams/{$labNoFile->id}", ['status' => 'Disponível'])
            ->assertUnprocessable()->assertJsonValidationErrors(['status']);

        // Ultrassonografia CAN transition Aguardando -> Realizado without file
        $this->putJson("/api/exams/{$usgNoFile->id}", ['status' => 'Realizado'])
            ->assertOk()->assertJsonPath('data.status', 'Realizado');

        // Ultrassonografia cannot become Disponível without file_path
        $this->putJson("/api/exams/{$usgNoFile->id}", ['status' => 'Disponível'])
            ->assertUnprocessable()->assertJsonValidationErrors(['status']);

        // Ultrassonografia cannot use Em análise or Entregue
        $this->putJson("/api/exams/{$usgNoFile->id}", ['status' => 'Em análise'])
            ->assertUnprocessable()->assertJsonValidationErrors(['status']);
        $this->putJson("/api/exams/{$usgNoFile->id}", ['status' => 'Entregue'])
            ->assertUnprocessable()->assertJsonValidationErrors(['status']);

        // Staff opening exam without file returns 422 with clear message
        $this->getJson("/api/exams/{$usgNoFile->id}/open")
            ->assertUnprocessable()
            ->assertJsonPath('errors.file_path.0', 'Este exame foi realizado e entregue presencialmente; não há arquivo digital anexado.');
    }

    public function test_dashboard_counts_only_in_analysis_as_pending_and_entregue_or_disponivel_as_released_today(): void
    {
        Storage::fake(ExamResultService::DISK);

        $admin = $this->createUserWithRole('admin');
        $patient = Patient::create([
            'full_name' => 'Paciente Dashboard',
            'cpf' => '111.444.777-22',
        ]);

        $day = '2026-12-29';

        // 1. Laboratorial "Em análise" -> counts in pending, NOT in released_today
        ExamResult::create([
            'patient_id' => $patient->id,
            'uploaded_by' => $admin->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma Pendente',
            'exam_date' => $day,
            'status' => 'Em análise',
            'released_at' => null,
        ]);

        // 2. Ultrassom "Aguardando" and "Realizado" (no file) -> neither counts in pending nor released_today
        ExamResult::create([
            'patient_id' => $patient->id,
            'uploaded_by' => $admin->id,
            'category' => 'Ultrassonografia',
            'title' => 'USG Aguardando',
            'exam_date' => $day,
            'status' => 'Aguardando',
            'released_at' => null,
        ]);
        ExamResult::create([
            'patient_id' => $patient->id,
            'uploaded_by' => $admin->id,
            'category' => 'Ultrassonografia',
            'title' => 'USG Presencial',
            'exam_date' => $day,
            'status' => 'Realizado',
            'released_at' => null,
        ]);

        // 3. Laboratorial "Entregue" today -> counts in released_today
        ExamResult::create([
            'patient_id' => $patient->id,
            'uploaded_by' => $admin->id,
            'category' => 'Laboratorial',
            'title' => 'Glicemia Entregue',
            'exam_date' => $day,
            'file_path' => 'p/glicemia.pdf',
            'status' => 'Entregue',
            'released_at' => "{$day} 10:00:00",
        ]);

        // 4. Ultrassom "Disponível" today -> counts in released_today
        ExamResult::create([
            'patient_id' => $patient->id,
            'uploaded_by' => $admin->id,
            'category' => 'Ultrassom',
            'title' => 'USG Disponível Hoje',
            'exam_date' => $day,
            'file_path' => 'p/usg.pdf',
            'status' => 'Disponível',
            'released_at' => "{$day} 14:30:00",
        ]);

        // 5. Laboratorial "Entregue" yesterday -> does NOT count in today's released_today
        ExamResult::create([
            'patient_id' => $patient->id,
            'uploaded_by' => $admin->id,
            'category' => 'Laboratorial',
            'title' => 'Exame de Ontem',
            'exam_date' => '2026-12-28',
            'file_path' => 'p/ontem.pdf',
            'status' => 'Entregue',
            'released_at' => '2026-12-28 16:00:00',
        ]);

        Sanctum::actingAs($admin);
        $this->getJson("/api/dashboard/metrics?day={$day}")
            ->assertOk()
            ->assertJsonPath('data.exams_pending_count', 1)
            ->assertJsonPath('data.exams_released_today', 2);
    }

    public function test_exam_created_with_immediate_file_derives_entregue_for_lab_and_disponivel_for_ultrasound(): void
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
        $this->post('/api/exams', [
            'patient_id' => $patient->id,
            'category' => 'Laboratorial',
            'title' => 'Glicemia de Jejum',
            'exam_date' => '2026-12-26',
            'register_in_cash' => false,
            'file' => UploadedFile::fake()->create('glicemia.pdf', 80, 'application/pdf'),
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'Entregue')
            ->assertJsonPath('data.has_file', true);

        $this->post('/api/exams', [
            'patient_id' => $patient->id,
            'category' => 'Ultrassonografia',
            'title' => 'USG Pélvica',
            'exam_date' => '2026-12-26',
            'register_in_cash' => false,
            'file' => UploadedFile::fake()->create('usg-pelvica.pdf', 95, 'application/pdf'),
        ], ['Accept' => 'application/json'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'Disponível')
            ->assertJsonPath('data.has_file', true);

        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonCount(2, 'data');
    }
}
