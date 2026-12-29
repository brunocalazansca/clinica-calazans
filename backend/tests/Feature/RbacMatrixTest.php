<?php

namespace Tests\Feature;

use App\Models\ClinicalDocument;
use App\Models\Doctor;
use App\Models\Employee;
use App\Models\EmployeeDayOff;
use App\Models\ExamCatalog;
use App\Models\Patient;
use App\Models\SalaryAdvance;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class RbacMatrixTest extends TestCase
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

    public function test_recepcao_is_blocked_from_clinical_records_hr_management_and_catalog_writes(): void
    {
        $recepcao = $this->createUserWithRole('recepcao');
        $otherRecepcao = $this->createUserWithRole('recepcao');

        $ownEmployee = Employee::create([
            'user_id' => $recepcao->id,
            'full_name' => 'Ana Própria',
            'cpf' => '111.222.333-44',
            'job_title' => 'Recepcionista',
            'department' => 'Recepção',
            'base_salary' => 2400,
            'hire_date' => '2025-01-01',
            'active' => true,
        ]);

        $otherEmployee = Employee::create([
            'user_id' => $otherRecepcao->id,
            'full_name' => 'Beatriz Outra',
            'cpf' => '555.666.777-88',
            'job_title' => 'Recepcionista',
            'department' => 'Recepção',
            'base_salary' => 2400,
            'hire_date' => '2025-01-01',
            'active' => true,
        ]);

        $patient = Patient::create(['full_name' => 'Paciente Teste', 'cpf' => '123.456.789-01']);
        $doctor = Doctor::create([
            'full_name' => 'Dra. Laura',
            'crm' => 'CRM-DF 9090',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);
        $catalog = ExamCatalog::create([
            'name' => 'Hemograma',
            'financial_category' => 'Laboratorial',
            'price_cash' => 50,
            'price_card' => 60,
            'active' => true,
        ]);
        $doc = ClinicalDocument::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'receituario',
            'title' => 'Receita Padrão',
            'content' => 'Uso contínuo',
            'issued_at' => now(),
            'created_by' => $recepcao->id,
        ]);
        $dayOff = EmployeeDayOff::create([
            'employee_id' => $otherEmployee->id,
            'off_date' => '2026-12-30',
            'status' => 'Pendente',
        ]);
        $advance = SalaryAdvance::create([
            'employee_id' => $otherEmployee->id,
            'amount' => 200,
            'request_date' => '2026-12-26',
            'reason' => 'Emergência',
            'status' => 'Pendente',
        ]);

        Sanctum::actingAs($recepcao);

        // Allowed for recepcao
        $this->getJson('/api/dashboard/metrics')->assertOk();
        $this->getJson('/api/patients')->assertOk();
        $this->getJson('/api/finance/catalog')->assertOk();
        $this->getJson('/api/queue')->assertOk();
        $this->getJson('/api/clinical-documents')->assertOk();
        $this->getJson("/api/clinical-documents/{$doc->id}/pdf-payload")->assertOk();

        // Own HR allowed without passing another employee_id
        $this->getJson('/api/time-tracking')->assertOk();
        $this->getJson('/api/time-tracking/balances')->assertOk();
        $this->getJson('/api/days-off/calendar')->assertOk();
        $this->postJson('/api/days-off', [
            'off_date' => '2026-12-29',
        ])->assertCreated()->assertJsonPath('data.employee_id', $ownEmployee->id);
        $this->postJson('/api/salary-advances', [
            'amount' => 150,
            'reason' => 'Transporte',
        ])->assertCreated()->assertJsonPath('data.employee_id', $ownEmployee->id);

        // Allowed read-only clinical history & visits for recepcao (view/print only)
        $this->getJson('/api/visits')->assertOk();
        $this->getJson("/api/patients/{$patient->id}/clinical-history")->assertOk();

        // Blocked: Visit writes, protocols, reviews, corrections
        $this->postJson('/api/visits', [])->assertForbidden();
        $this->getJson('/api/protocols')->assertForbidden();
        $this->postJson('/api/protocols', [])->assertForbidden();
        $this->getJson('/api/reviews')->assertForbidden();
        $this->getJson('/api/corrections')->assertForbidden();

        // Blocked: Clinical document writes
        $this->postJson('/api/clinical-documents', [
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'type' => 'receituario',
            'title' => 'Tentativa',
            'content' => 'Conteúdo',
        ])->assertForbidden();
        $this->putJson("/api/clinical-documents/{$doc->id}", ['title' => 'Edit'])->assertForbidden();
        $this->deleteJson("/api/clinical-documents/{$doc->id}")->assertForbidden();

        // Blocked: Employees management & catalog/doctor/schedule writes
        $this->getJson('/api/employees')->assertForbidden();
        $this->postJson('/api/employees', [])->assertForbidden();
        $this->postJson('/api/finance/catalog', [
            'name' => 'Novo Exame',
            'financial_category' => 'Ultrassonografia',
            'price_cash' => 100,
            'price_card' => 110,
        ])->assertForbidden();
        $this->putJson("/api/finance/catalog/{$catalog->id}", ['price_cash' => 999])->assertForbidden();
        $this->deleteJson("/api/finance/catalog/{$catalog->id}")->assertForbidden();
        $this->postJson('/api/schedules/doctors', [])->assertForbidden();
        $this->postJson('/api/schedules/doctor-schedules', [])->assertForbidden();

        // Blocked: Admin HR decisions & manual time adjustment
        $this->postJson('/api/time-tracking/adjust', [])->assertForbidden();
        $this->patchJson("/api/days-off/{$dayOff->id}/decide", ['status' => 'Aprovado'])->assertForbidden();
        $this->patchJson("/api/salary-advances/{$advance->id}/decide", ['status' => 'Aprovado'])->assertForbidden();

        // Blocked: Accessing or requesting HR data of ANOTHER employee -> 403
        $this->getJson("/api/time-tracking?employee_id={$otherEmployee->id}")->assertForbidden();
        $this->getJson("/api/days-off?employee_id={$otherEmployee->id}")->assertForbidden();
        $this->postJson('/api/days-off', [
            'employee_id' => $otherEmployee->id,
            'off_date' => '2026-12-31',
        ])->assertForbidden();
        $this->getJson("/api/salary-advances?employee_id={$otherEmployee->id}")->assertForbidden();
        $this->postJson('/api/salary-advances', [
            'employee_id' => $otherEmployee->id,
            'amount' => 300,
            'reason' => 'Outro',
        ])->assertForbidden();
    }

    public function test_medico_accesses_clinical_modules_and_is_blocked_from_finance_dashboard_and_hr(): void
    {
        $medico = $this->createUserWithRole('medico');
        $patient = Patient::create(['full_name' => 'Paciente Clínica', 'cpf' => '222.333.444-55']);

        Sanctum::actingAs($medico);

        // Allowed for medico
        $this->getJson('/api/patients')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/patients/{$patient->id}")->assertOk();
        $this->getJson("/api/patients/{$patient->id}/clinical-history")->assertOk();
        $this->getJson('/api/queue')->assertOk();
        $this->getJson('/api/visits')->assertOk();
        $this->getJson('/api/protocols')->assertOk();
        $this->getJson('/api/clinical-documents')->assertOk();
        $this->getJson('/api/reviews')->assertOk();
        $this->getJson('/api/corrections')->assertOk();
        $this->getJson('/api/exams')->assertOk();

        // Blocked for medico -> 403
        $this->getJson('/api/dashboard/metrics')->assertForbidden();
        $this->postJson('/api/patients', ['full_name' => 'X', 'cpf' => '999.000.111-22'])->assertForbidden();
        $this->getJson('/api/finance/catalog')->assertForbidden();
        $this->getJson('/api/finance/transactions')->assertForbidden();
        $this->getJson('/api/finance/cash-closings')->assertForbidden();
        $this->getJson('/api/employees')->assertForbidden();
        $this->getJson('/api/time-tracking')->assertForbidden();
        $this->getJson('/api/days-off')->assertForbidden();
        $this->getJson('/api/salary-advances')->assertForbidden();
    }

    public function test_paciente_is_blocked_from_all_internal_clinical_financial_and_team_endpoints(): void
    {
        $paciente = $this->createUserWithRole('paciente');
        $patient = Patient::create([
            'user_id' => $paciente->id,
            'full_name' => 'Paciente Portal',
            'cpf' => '333.444.555-66',
        ]);

        Sanctum::actingAs($paciente);

        // Allowed for paciente
        $this->getJson('/api/auth/me')->assertOk();
        $this->getJson('/api/exams')->assertOk();
        $this->getJson('/api/schedules/doctors')->assertOk();
        $this->getJson('/api/schedules/appointments')->assertOk();

        // Blocked for paciente -> 403
        $this->getJson('/api/dashboard/metrics')->assertForbidden();
        $this->getJson("/api/patients/{$patient->id}")->assertForbidden();
        $this->getJson("/api/patients/{$patient->id}/clinical-history")->assertForbidden();
        $this->getJson('/api/employees')->assertForbidden();
        $this->getJson('/api/finance/catalog')->assertForbidden();
        $this->getJson('/api/finance/transactions')->assertForbidden();
        $this->getJson('/api/finance/cash-closings')->assertForbidden();
        $this->getJson('/api/time-tracking')->assertForbidden();
        $this->getJson('/api/days-off')->assertForbidden();
        $this->getJson('/api/salary-advances')->assertForbidden();
        $this->getJson('/api/queue')->assertForbidden();
        $this->getJson('/api/visits')->assertForbidden();
        $this->getJson('/api/protocols')->assertForbidden();
        $this->getJson('/api/clinical-documents')->assertForbidden();
        $this->getJson('/api/reviews')->assertForbidden();
        $this->getJson('/api/corrections')->assertForbidden();
        $this->getJson('/api/users')->assertForbidden();
    }

    public function test_sole_admin_cannot_change_own_role_until_a_second_admin_exists(): void
    {
        $soleAdmin = $this->createUserWithRole('admin', ['name' => 'Gerente Único']);
        $otherUser = $this->createUserWithRole('recepcao', ['name' => 'Segunda Pessoa']);

        // Non-admin cannot access user management
        Sanctum::actingAs($otherUser);
        $this->getJson('/api/users')->assertForbidden();
        $this->putJson("/api/users/{$soleAdmin->id}/role", ['role' => 'paciente'])->assertForbidden();

        // As the sole admin, trying to change own role to another role MUST fail with 422
        Sanctum::actingAs($soleAdmin);
        $this->putJson("/api/users/{$soleAdmin->id}/role", ['role' => 'recepcao'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['role']);

        $this->postJson('/api/users/role', [
            'user_id' => $soleAdmin->id,
            'role' => 'medico',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['role']);

        $this->deleteJson("/api/users/{$soleAdmin->id}/role")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['role']);

        $this->assertTrue($soleAdmin->fresh()->hasRole('admin'));

        // Promote a second user to admin -> now 2 admins exist
        $this->putJson("/api/users/{$otherUser->id}/role", ['role' => 'admin'])
            ->assertOk()
            ->assertJsonPath('data.role', 'admin');

        // Now the first admin CAN change their role because another admin remains
        $this->putJson("/api/users/{$soleAdmin->id}/role", ['role' => 'recepcao'])
            ->assertOk()
            ->assertJsonPath('data.role', 'recepcao');

        $this->assertTrue($soleAdmin->fresh()->hasRole('recepcao'));
        $this->assertTrue($otherUser->fresh()->hasRole('admin'));
    }
}
