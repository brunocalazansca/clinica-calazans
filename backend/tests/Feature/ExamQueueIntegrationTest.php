<?php

namespace Tests\Feature;

use App\Models\Doctor;
use App\Models\ExamResult;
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
        $patient = Patient::create([
            'full_name' => 'Mariana Queiroz',
            'cpf' => '123.123.123-01',
        ]);
        $doctor = Doctor::create([
            'full_name' => 'Dr. Ricardo Calazans',
            'crm' => 'CRM-DF 55441',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        // Prime queue cache before creating exams so we also assert cache invalidation
        $this->getJson('/api/queue')->assertOk()->assertJsonCount(0, 'data');

        $mappings = [
            ['category' => 'Laboratorial', 'title' => 'Hemograma Completo', 'expected_service' => 'laboratorial', 'priority' => 'normal'],
            ['category' => 'Clínico', 'title' => 'Exame Clínico', 'expected_service' => 'clinico', 'priority' => 'normal'],
            ['category' => 'Ultrassonografia', 'title' => 'USG Abdominal Total', 'expected_service' => 'ultrassom', 'priority' => 'prioritario'],
            ['category' => 'Ultrassom', 'title' => 'USG Tireoide', 'expected_service' => 'ultrassom', 'priority' => 'urgente'],
            ['category' => 'Endoscopia', 'title' => 'Endoscopia Digestiva Alta', 'expected_service' => 'endoscopia', 'priority' => 'normal'],
            ['category' => 'Colonoscopia', 'title' => 'Colonoscopia Diagnóstica', 'expected_service' => 'colonoscopia', 'priority' => 'prioritario'],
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
            $this->assertSame($doctor->id, $queueEntry->doctor_id);
            $this->assertSame($item['expected_service'], $queueEntry->service_type);
            $this->assertSame($item['priority'], $queueEntry->priority);
            $this->assertSame('aguardando', $queueEntry->status);
            $this->assertSame($recepcao->id, $queueEntry->created_by);
            $this->assertSame($queueEntry->id, $res->json('data.queue_entry_id'));
        }

        // Queue API must expose all 6 entries (cache invalidated) with lightweight exam_result summary
        $queueResponse = $this->getJson('/api/queue')->assertOk();
        $queueResponse->assertJsonCount(6, 'data');
        $first = $queueResponse->json('data.0');
        $this->assertSame('urgente', $first['priority']);
        $this->assertNotNull($first['exam_result_id']);
        $this->assertSame('USG Tireoide', $first['exam_result']['title']);
        $this->assertSame('Ultrassom', $first['exam_result']['category']);
        $this->assertSame('Em análise', $first['exam_result']['status']);
        $this->assertFalse($first['exam_result']['has_file']);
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
            ->assertJsonPath('data.status', 'Em análise');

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

        // 2. With attached file and omitted send_to_queue -> defaults to false (no queue entry)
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

    public function test_finalizing_linked_queue_entry_keeps_exam_in_analysis_until_report_attached_via_exam_result_endpoint(): void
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

        // 1. Create exam without file (send_to_queue defaults to true)
        $examRes = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassonografia',
            'title' => 'Ultrassonografia Obstétrica',
            'register_in_cash' => false,
        ])->assertCreated();

        $examId = (string) $examRes->json('data.id');
        $queueId = (string) $examRes->json('data.queue_entry_id');
        $this->assertNotEmpty($queueId);

        // 2. Finalize queue entry WITHOUT attaching a report file -> exam must remain "Em análise" (RN-012)
        $finished = $this->patchJson("/api/queue/{$queueId}/status", [
            'status' => 'finalizado',
        ])->assertOk();

        $finished
            ->assertJsonPath('data.status', 'finalizado')
            ->assertJsonPath('data.exam_result_id', $examId)
            ->assertJsonPath('data.exam_result.status', 'Em análise')
            ->assertJsonPath('data.exam_result.has_file', false);

        $this->assertNotNull($finished->json('data.finished_at'));
        $this->assertSame('Em análise', ExamResult::findOrFail($examId)->status);

        // Patient still cannot view exam while in analysis (RN-013)
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')->assertOk()->assertJsonCount(0, 'data');

        // 3. Attach report via POST /api/exams/{exam}/result -> promotes to "Disponível" + updates queue cache
        Sanctum::actingAs($medico);
        $uploaded = $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('laudo-obstetrica.pdf', 200, 'application/pdf'),
        ], ['Accept' => 'application/json']);

        $uploaded
            ->assertOk()
            ->assertJsonPath('data.status', 'Disponível')
            ->assertJsonPath('data.has_file', true);

        $exam = ExamResult::findOrFail($examId);
        $this->assertNotNull($exam->released_at);
        $this->assertNotNull($exam->file_path);
        Storage::disk(ExamResultService::DISK)->assertExists($exam->file_path);

        // Queue list reflects updated exam status & has_file (DomainCache invalidated)
        $this->getJson('/api/queue')
            ->assertOk()
            ->assertJsonPath('data.0.exam_result.status', 'Disponível')
            ->assertJsonPath('data.0.exam_result.has_file', true);

        // Patient now sees the exam in the portal (RN-013, RN-014)
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $examId)
            ->assertJsonPath('data.0.status', 'Disponível');
    }

    public function test_finalizing_linked_queue_entry_with_file_attaches_and_releases_atomically(): void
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
}
