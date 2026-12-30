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

class ExamFinancialIntegrationTest extends TestCase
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

    public function test_single_exam_registers_in_cash_with_server_authoritative_pricing_for_cash_and_card(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $patient = Patient::create(['full_name' => 'Ana Souza', 'cpf' => '111.111.111-11']);
        $doctor = Doctor::create([
            'full_name' => 'Dr. Ricardo Calazans',
            'crm' => 'CRM-DF 12345',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);

        $usg = ExamCatalog::create([
            'name' => 'Ultrassonografia Abdominal',
            'financial_category' => 'Ultrassonografia',
            'price_cash' => 180.00,
            'price_card' => 200.00,
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);

        // Prime finance cache before creating exam to assert invalidation
        $this->getJson('/api/finance/transactions?date=2026-12-29')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        // 1. Default payment_method (Dinheiro) + forged amount/category must be ignored (RN-016)
        $resCash = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassonografia',
            'title' => 'Ultrassonografia Abdominal',
            'exam_catalog_id' => $usg->id,
            'transaction_date' => '2026-12-29',
            'amount' => 0.01,
            'financial_category' => 'Laboratorial',
        ])->assertCreated();

        $examCashId = (string) $resCash->json('data.id');
        $resCash
            ->assertJsonPath('data.registered_in_cash', true)
            ->assertJsonPath('data.payment_method', 'Dinheiro')
            ->assertJsonPath('data.financial_total', 180)
            ->assertJsonCount(1, 'data.financial_transactions');

        $txCash = FinancialTransaction::where('exam_result_id', $examCashId)->first();
        $this->assertNotNull($txCash);
        $this->assertSame('Dinheiro', $txCash->payment_method);
        $this->assertSame(180.0, (float) $txCash->amount);
        $this->assertSame('Ultrassonografia', $txCash->financial_category);
        $this->assertSame($usg->id, $txCash->exam_catalog_id);
        $this->assertSame($recepcao->id, $txCash->recorded_by);

        // 2. Explicit Cartão payment_method
        $resCard = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Ultrassonografia',
            'title' => 'Ultrassonografia Abdominal',
            'exam_catalog_ids' => [$usg->id],
            'payment_method' => 'Cartão',
            'transaction_date' => '2026-12-29',
        ])->assertCreated();

        $resCard
            ->assertJsonPath('data.payment_method', 'Cartão')
            ->assertJsonPath('data.financial_total', 200);

        // Finance endpoint reflects both transactions immediately with exam_result_id exposed
        $financeList = $this->getJson('/api/finance/transactions?date=2026-12-29')->assertOk();
        $financeList->assertJsonCount(2, 'data');
        $this->assertNotNull($financeList->json('data.0.exam_result_id'));
        $this->assertNotNull($financeList->json('data.1.exam_result_id'));
    }

    public function test_multiple_exams_in_same_request_apply_bundle_pricing_and_deduplicate_ids(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $patient = Patient::create(['full_name' => 'Bruno Costa', 'cpf' => '222.222.222-22']);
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

        // Pass duplicate hemograma ID to verify deduplication -> 2 unique exams -> bundle price (15 + 15 = 30)
        $res = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma · Glicemia Jejum',
            'exam_catalog_ids' => [$hemograma->id, $glicemia->id, $hemograma->id],
            'payment_method' => 'Dinheiro',
            'transaction_date' => '2026-12-29',
        ])->assertCreated();

        $examId = (string) $res->json('data.id');
        $res
            ->assertJsonPath('data.registered_in_cash', true)
            ->assertJsonPath('data.financial_total', 30)
            ->assertJsonCount(2, 'data.financial_transactions');

        $txs = FinancialTransaction::where('exam_result_id', $examId)->get();
        $this->assertCount(2, $txs);
        $this->assertEquals(30.0, round((float) $txs->sum('amount'), 2));
    }

    public function test_exam_creation_blocks_with_422_and_rolls_back_atomically_when_cash_is_closed(): void
    {
        Storage::fake(ExamResultService::DISK);

        $admin = $this->createUserWithRole('admin');
        $patient = Patient::create(['full_name' => 'Carla Dias', 'cpf' => '333.333.333-33']);
        $doctor = Doctor::create([
            'full_name' => 'Dra. Julia Calazans',
            'crm' => 'CRM-DF 99999',
            'specialty' => 'Laboratorial',
            'active' => true,
        ]);
        $hemograma = ExamCatalog::create([
            'name' => 'Hemograma',
            'financial_category' => 'Laboratorial',
            'price_cash' => 25.00,
            'price_card' => 25.00,
            'active' => true,
        ]);

        CashClosing::create([
            'closing_date' => '2026-12-29',
            'closed_by_user_id' => $admin->id,
            'closed_by_name' => $admin->name,
            'system_total_cash' => 0,
            'system_total_card' => 0,
            'declared_cash' => 0,
            'declared_card' => 0,
            'total_laboratorial' => 0,
            'total_clinico' => 0,
            'total_imagem' => 0,
        ]);

        Sanctum::actingAs($admin);

        $this->post('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma',
            'exam_catalog_ids' => [$hemograma->id],
            'transaction_date' => '2026-12-29',
            'send_to_queue' => true,
            'file' => UploadedFile::fake()->create('laudo.pdf', 100, 'application/pdf'),
        ], ['Accept' => 'application/json'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['transaction_date']);

        // Complete rollback: no exam, no queue entry, no financial transaction, no orphan S3 file (RN-015, RNF-013)
        $this->assertSame(0, ExamResult::count());
        $this->assertSame(0, QueueEntry::count());
        $this->assertSame(0, FinancialTransaction::count());
        $this->assertEmpty(Storage::disk(ExamResultService::DISK)->allFiles());
    }

    public function test_exam_created_with_register_in_cash_false_does_not_create_financial_transaction(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $patient = Patient::create(['full_name' => 'Diego Alves', 'cpf' => '444.444.444-44']);

        Sanctum::actingAs($recepcao);

        $res = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'category' => 'Laboratorial',
            'title' => 'Exame Cortesia',
            'register_in_cash' => false,
        ])->assertCreated();

        $res
            ->assertJsonPath('data.registered_in_cash', false)
            ->assertJsonPath('data.financial_total', 0)
            ->assertJsonCount(0, 'data.financial_transactions');

        $this->assertSame(0, FinancialTransaction::count());
    }

    public function test_deleting_exam_removes_linked_transactions_when_cash_open_and_blocks_when_closed(): void
    {
        Storage::fake(ExamResultService::DISK);

        $admin = $this->createUserWithRole('admin');
        $patient = Patient::create(['full_name' => 'Elisa Martins', 'cpf' => '555.555.555-55']);
        $usg = ExamCatalog::create([
            'name' => 'USG Tireoide',
            'financial_category' => 'Ultrassonografia',
            'price_cash' => 160.00,
            'price_card' => 180.00,
            'active' => true,
        ]);

        Sanctum::actingAs($admin);

        // 1. Open cash -> deleting exam removes linked financial transaction cleanly
        $openExam = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'category' => 'Ultrassonografia',
            'title' => 'USG Tireoide',
            'exam_catalog_ids' => [$usg->id],
            'transaction_date' => '2026-12-28',
        ])->assertCreated();

        $openExamId = (string) $openExam->json('data.id');
        $this->assertSame(1, FinancialTransaction::where('exam_result_id', $openExamId)->count());
        $this->assertSame(1, QueueEntry::where('exam_result_id', $openExamId)->count());

        $this->deleteJson("/api/exams/{$openExamId}")->assertOk();
        $this->assertSame(0, ExamResult::where('id', $openExamId)->count());
        $this->assertSame(0, FinancialTransaction::where('exam_result_id', $openExamId)->count());
        $this->assertSame(0, QueueEntry::where('exam_result_id', $openExamId)->count());

        // 2. Closed cash -> deleting exam is blocked with 422 and preserves exam + transaction
        $closedExam = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'category' => 'Ultrassonografia',
            'title' => 'USG Tireoide',
            'exam_catalog_ids' => [$usg->id],
            'transaction_date' => '2026-12-29',
        ])->assertCreated();

        $closedExamId = (string) $closedExam->json('data.id');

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

        $this->deleteJson("/api/exams/{$closedExamId}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['transaction_date']);

        $this->assertSame(1, ExamResult::where('id', $closedExamId)->count());
        $this->assertSame(1, FinancialTransaction::where('exam_result_id', $closedExamId)->count());
    }

    public function test_exam_result_resource_hides_financial_data_from_medico_and_paciente(): void
    {
        Storage::fake(ExamResultService::DISK);

        $recepcao = $this->createUserWithRole('recepcao');
        $medico = $this->createUserWithRole('medico');
        $patientUser = $this->createUserWithRole('paciente', ['username' => 'fabio.nunes']);

        $patient = Patient::create([
            'user_id' => $patientUser->id,
            'full_name' => 'Fábio Nunes',
            'cpf' => '666.666.666-66',
        ]);
        $doctor = Doctor::create([
            'user_id' => $medico->id,
            'full_name' => 'Dr. Marcos Calazans',
            'crm' => 'CRM-DF 55667',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);
        $tsh = ExamCatalog::create([
            'name' => 'TSH',
            'financial_category' => 'Laboratorial',
            'price_cash' => 20.00,
            'price_card' => 22.00,
            'active' => true,
        ]);

        Sanctum::actingAs($recepcao);
        $created = $this->post('/api/exams', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'category' => 'Laboratorial',
            'title' => 'TSH',
            'exam_catalog_ids' => [$tsh->id],
            'payment_method' => 'Cartão',
            'file' => UploadedFile::fake()->create('tsh.pdf', 80, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated();

        $examId = (string) $created->json('data.id');

        // Recepcao (staff) sees financial summary on list & show
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonPath('data.0.registered_in_cash', true)
            ->assertJsonPath('data.0.payment_method', 'Cartão')
            ->assertJsonPath('data.0.financial_total', 22);

        $this->getJson("/api/exams/{$examId}")
            ->assertOk()
            ->assertJsonPath('data.financial_total', 22);

        // Medico must NEVER see financial fields (RNF-004)
        Sanctum::actingAs($medico);
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonMissingPath('data.0.registered_in_cash')
            ->assertJsonMissingPath('data.0.payment_method')
            ->assertJsonMissingPath('data.0.financial_total')
            ->assertJsonMissingPath('data.0.financial_transactions');

        $this->getJson("/api/exams/{$examId}")
            ->assertOk()
            ->assertJsonMissingPath('data.registered_in_cash')
            ->assertJsonMissingPath('data.payment_method')
            ->assertJsonMissingPath('data.financial_total')
            ->assertJsonMissingPath('data.financial_transactions');

        // Paciente must NEVER see financial fields (RNF-004)
        Sanctum::actingAs($patientUser);
        $this->getJson('/api/exams')
            ->assertOk()
            ->assertJsonMissingPath('data.0.registered_in_cash')
            ->assertJsonMissingPath('data.0.payment_method')
            ->assertJsonMissingPath('data.0.financial_total')
            ->assertJsonMissingPath('data.0.financial_transactions');

        $this->getJson("/api/exams/{$examId}")
            ->assertOk()
            ->assertJsonMissingPath('data.registered_in_cash')
            ->assertJsonMissingPath('data.payment_method')
            ->assertJsonMissingPath('data.financial_total')
            ->assertJsonMissingPath('data.financial_transactions');
    }
}
