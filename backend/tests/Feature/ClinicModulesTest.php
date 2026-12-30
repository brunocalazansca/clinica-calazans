<?php

namespace Tests\Feature;

use App\Models\Doctor;
use App\Models\DoctorSchedule;
use App\Models\Employee;
use App\Models\ExamCatalog;
use App\Models\ExamResult;
use App\Models\Patient;
use App\Models\TimeEntry;
use App\Models\User;
use App\Services\ExamResultService;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class ClinicModulesTest extends TestCase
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

    public function test_public_register_assigns_only_paciente_and_blocks_staff_endpoints(): void
    {
        $register = $this->postJson('/api/auth/register', [
            'name' => 'Maria Paciente',
            'email' => 'maria@example.com',
            'password' => 'secret123',
        ]);

        $register
            ->assertCreated()
            ->assertJsonPath('data.user.role', 'paciente');

        $token = $register->json('data.token');

        $this->withToken($token)
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('data.email', 'maria@example.com');

        $this->withToken($token)
            ->getJson('/api/dashboard/metrics')
            ->assertForbidden();

        $this->withToken($token)
            ->postJson('/api/auth/logout')
            ->assertOk();
    }

    public function test_exam_result_security_allows_only_patient_owner_for_released_exams_and_returns_signed_url(): void
    {
        Storage::fake(ExamResultService::DISK);

        $staff = $this->createUserWithRole('recepcao');
        $patientUserA = $this->createUserWithRole('paciente');
        $patientUserB = $this->createUserWithRole('paciente');

        $patientA = Patient::create([
            'user_id' => $patientUserA->id,
            'full_name' => 'Paciente A',
            'cpf' => '111.111.111-11',
        ]);
        Patient::create([
            'user_id' => $patientUserB->id,
            'full_name' => 'Paciente B',
            'cpf' => '222.222.222-22',
        ]);

        Sanctum::actingAs($staff);

        // Create Laboratorial exam WITHOUT file -> starts as "Em análise"
        $upload = $this->postJson('/api/exams', [
            'patient_id' => $patientA->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma Completo',
            'exam_date' => '2026-12-24',
            'register_in_cash' => false,
        ]);

        $upload->assertCreated()->assertJsonPath('data.status', 'Em análise');
        $examId = $upload->json('data.id');

        // Patient A cannot open or list while still "Em análise"
        Sanctum::actingAs($patientUserA);
        $this->getJson("/api/exams/{$examId}/open")->assertForbidden();
        $this->getJson('/api/exams')->assertOk()->assertJsonCount(0, 'data');

        // Staff attaches report file -> promotes to "Entregue"
        Sanctum::actingAs($staff);
        $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('laudo.pdf', 120, 'application/pdf'),
        ], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.status', 'Entregue')
            ->assertJsonPath('data.has_file', true);

        // Patient B still cannot access Patient A's exam
        Sanctum::actingAs($patientUserB);
        $this->getJson("/api/exams/{$examId}/open")->assertForbidden();

        // Patient A opens own released exam -> records viewed_at, delivered_at, downloaded_at & returns 60s temporaryUrl
        Sanctum::actingAs($patientUserA);
        $open = $this->getJson("/api/exams/{$examId}/open?download=true");
        $open
            ->assertOk()
            ->assertJsonPath('data.expires_in_seconds', 60);

        $this->assertNotEmpty($open->json('data.url'));

        $exam = ExamResult::findOrFail($examId);
        $this->assertNotNull($exam->viewed_at);
        $this->assertNotNull($exam->delivered_at);
        $this->assertNotNull($exam->downloaded_at);
    }

    public function test_financial_transaction_enforces_catalog_pricing_and_cash_closing_computes_totals_and_report(): void
    {
        $reception = $this->createUserWithRole('recepcao', ['name' => 'Ana Recepção']);
        Sanctum::actingAs($reception);

        $patient = Patient::create([
            'full_name' => 'João Silva',
            'cpf' => '333.333.333-33',
        ]);

        $lab = ExamCatalog::create([
            'name' => 'Hemograma Completo',
            'financial_category' => 'Laboratorial',
            'price_cash' => 45.00,
            'price_card' => 52.00,
            'active' => true,
        ]);

        $imagem = ExamCatalog::create([
            'name' => 'Ultrassonografia',
            'financial_category' => 'Ultrassonografia',
            'price_cash' => 180.00,
            'price_card' => 200.00,
            'active' => true,
        ]);

        // Even if client tries to send fake amount=1, server computes 45.00 (Dinheiro)
        $this->postJson('/api/finance/transactions', [
            'patient_id' => $patient->id,
            'exam_catalog_id' => $lab->id,
            'payment_method' => 'Dinheiro',
            'amount' => 1,
            'transaction_date' => '2026-12-24',
        ])->assertCreated()
            ->assertJsonPath('data.amount', 45)
            ->assertJsonPath('data.financial_category', 'Laboratorial');

        // Card transaction computes 200.00 (Cartão)
        $this->postJson('/api/finance/transactions', [
            'patient_id' => $patient->id,
            'exam_catalog_id' => $imagem->id,
            'payment_method' => 'Cartão',
            'transaction_date' => '2026-12-24',
        ])->assertCreated()
            ->assertJsonPath('data.amount', 200)
            ->assertJsonPath('data.financial_category', 'Ultrassonografia');

        // Cash closing stamps authenticated user and calculates totals & differences
        $closing = $this->postJson('/api/finance/cash-closings', [
            'closing_date' => '2026-12-24',
            'declared_cash' => 50.00,
            'declared_card' => 200.00,
        ]);

        $closing
            ->assertCreated()
            ->assertJsonPath('data.closed_by_user_id', $reception->id)
            ->assertJsonPath('data.closed_by_name', 'Ana Recepção')
            ->assertJsonPath('data.system_total_cash', 45)
            ->assertJsonPath('data.system_total_card', 200)
            ->assertJsonPath('data.cash_difference', 5)
            ->assertJsonPath('data.card_difference', 0)
            ->assertJsonPath('data.total_laboratorial', 45)
            ->assertJsonPath('data.total_imagem', 200);

        $closingId = $closing->json('data.id');

        // New transaction on closed date must fail with 422
        $this->postJson('/api/finance/transactions', [
            'patient_id' => $patient->id,
            'exam_catalog_id' => $lab->id,
            'payment_method' => 'Dinheiro',
            'transaction_date' => '2026-12-24',
        ])->assertUnprocessable();

        // Full PDF report data endpoint
        $this->getJson("/api/finance/cash-closings/{$closingId}/report")
            ->assertOk()
            ->assertJsonPath('data.summary.system_total', 245)
            ->assertJsonPath('data.summary.declared_total', 250)
            ->assertJsonCount(2, 'data.transactions');
    }

    public function test_overtime_completely_ignores_clock_in_and_sums_only_lunch_and_final_excess(): void
    {
        $admin = $this->createUserWithRole('admin');
        $empUser = $this->createUserWithRole('recepcao');

        $employee = Employee::create([
            'user_id' => $empUser->id,
            'full_name' => 'Carla Recepção',
            'cpf' => '444.444.444-44',
            'job_title' => 'Recepcionista',
            'department' => 'Recepção',
            'base_salary' => 2500,
            'daily_hours_target' => 8,
            'expected_lunch_out' => '12:00',
            'expected_clock_out' => '18:00',
            'hire_date' => '2025-01-01',
            'active' => true,
        ]);

        // Non-admin cannot adjust time entries
        Sanctum::actingAs($empUser);
        $this->postJson('/api/time-tracking/adjust', [
            'employee_id' => $employee->id,
            'entry_date' => '2026-12-24',
            'clock_in' => '07:00',
            'lunch_out' => '12:30',
            'lunch_in' => '13:30',
            'clock_out' => '18:45',
            'notes' => 'Ajuste manual',
        ])->assertForbidden();

        // Admin adjusts: clock_in 07:00 (ignored!), lunch_out 12:30 (+30m), clock_out 18:45 (+45m) => 75 min
        Sanctum::actingAs($admin);
        $this->postJson('/api/time-tracking/adjust', [
            'employee_id' => $employee->id,
            'entry_date' => '2026-12-24',
            'clock_in' => '07:00',
            'lunch_out' => '12:30',
            'lunch_in' => '13:30',
            'clock_out' => '18:45',
            'notes' => 'Horas extras autorizadas pela gerência',
        ])->assertOk()
            ->assertJsonPath('data.overtime_minutes', 75);

        // Sequential punch validation: punching lunch_out before clock_in fails with 422
        Sanctum::actingAs($empUser);
        $this->postJson('/api/time-tracking/punch', ['kind' => 'lunch_out'])
            ->assertUnprocessable();
    }

    public function test_day_off_blocks_with_422_on_ultrasound_day_when_coverage_drops_to_zero_and_deducts_overtime(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        $emp1 = Employee::create([
            'full_name' => 'Recepcionista 1',
            'cpf' => '555.555.555-55',
            'job_title' => 'Recepcionista',
            'department' => 'Recepção',
            'base_salary' => 2200,
            'hire_date' => '2025-01-01',
            'active' => true,
        ]);

        $emp2 = Employee::create([
            'full_name' => 'Recepcionista 2',
            'cpf' => '666.666.666-66',
            'job_title' => 'Recepcionista',
            'department' => 'Recepção',
            'base_salary' => 2200,
            'hire_date' => '2025-01-01',
            'active' => true,
        ]);

        // Give emp1 540 min (9h) overtime balance
        TimeEntry::create([
            'employee_id' => $emp1->id,
            'entry_date' => '2026-12-20',
            'clock_in' => '08:00',
            'lunch_out' => '12:00',
            'lunch_in' => '13:00',
            'clock_out' => '20:00',
            'overtime_minutes' => 540,
        ]);

        $doctor = Doctor::create([
            'full_name' => 'Dr. Carlos Ultrassom',
            'crm' => 'CRM-DF 12345',
            'specialty' => 'Radiologia',
            'active' => true,
        ]);

        DoctorSchedule::create([
            'doctor_id' => $doctor->id,
            'specific_date' => '2026-12-28',
            'start_time' => '08:00',
            'end_time' => '12:00',
            'service_type' => 'Ultrassom',
            'has_ultrasound' => true,
            'slot_duration_minutes' => 30,
            'active' => true,
        ]);

        // Approving emp1 on ultrasound day succeeds (1 receptionist remains) & deducts 8h (480 min)
        $first = $this->postJson('/api/days-off', [
            'employee_id' => $emp1->id,
            'off_date' => '2026-12-28',
            'deduct_from_overtime' => true,
            'status' => 'Aprovado',
        ]);

        $first
            ->assertCreated()
            ->assertJsonPath('data.status', 'Aprovado')
            ->assertJsonPath('data.hours_deducted', 8);

        // Balance drops from 540 to 60 min
        $this->getJson('/api/time-tracking/balances')
            ->assertOk()
            ->assertJsonFragment([
                'employee_id' => $emp1->id,
                'minutes' => 60,
            ]);

        // Scheduling emp2 on same ultrasound day drops coverage to 0 -> blocked with 422!
        $this->postJson('/api/days-off', [
            'employee_id' => $emp2->id,
            'off_date' => '2026-12-28',
            'status' => 'Aprovado',
        ])->assertUnprocessable()
            ->assertJsonPath('code', 'VALIDATION_ERROR');
    }

    public function test_salary_advances_and_dashboard_metrics_return_expected_aggregates(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        $employee = Employee::create([
            'full_name' => 'Fernanda Souza',
            'cpf' => '777.777.777-77',
            'job_title' => 'Recepcionista',
            'department' => 'Recepção',
            'base_salary' => 3000,
            'hire_date' => '2025-01-01',
            'active' => true,
        ]);

        $advance = $this->postJson('/api/salary-advances', [
            'employee_id' => $employee->id,
            'amount' => 450,
            'request_date' => '2026-12-24',
            'reason' => 'Despesas médicas',
        ])->assertCreated();

        $advanceId = $advance->json('data.id');

        $this->patchJson("/api/salary-advances/{$advanceId}/decide", [
            'status' => 'Aprovado',
        ])->assertOk()->assertJsonPath('data.status', 'Aprovado');

        $this->getJson('/api/salary-advances/summary?month=2026-12')
            ->assertOk()
            ->assertJsonPath('data.totals_by_status.Aprovado', 450)
            ->assertJsonPath('data.employees.0.remaining_salary', 2550);

        $this->getJson('/api/dashboard/metrics?day=2026-12-24')
            ->assertOk()
            ->assertJsonStructure([
                'success',
                'data' => [
                    'date',
                    'daily_revenue' => ['cash', 'card', 'total', 'receipts_count'],
                    'exams_released_today',
                    'appointments_today' => ['total', 'confirmed', 'requested'],
                    'team' => ['active_employees', 'open_time_entries_today'],
                    'next_ultrasound_coverage',
                    'monthly_advances',
                    'finance_series',
                    'overtime_balances',
                ],
            ])
            ->assertJsonPath('data.monthly_advances.total_approved', 450)
            ->assertJsonPath('data.team.active_employees', 1);
    }
}
