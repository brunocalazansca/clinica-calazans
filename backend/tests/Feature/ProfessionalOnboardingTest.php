<?php

namespace Tests\Feature;

use App\Models\Employee;
use App\Models\ExamResult;
use App\Models\Patient;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as SocialiteUser;
use Tests\TestCase;

class ProfessionalOnboardingTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
    }

    private function createUserWithRole(string $role, array $overrides = []): User
    {
        $user = User::factory()->create(array_merge([
            'active' => true,
            'onboarding_completed_at' => now(),
        ], $overrides));
        $user->assignRole($role);

        return $user;
    }

    public function test_admin_registers_employees_and_doctors_requiring_confirmed_password_and_rejects_admin_role(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        // Reject `admin` role on employee creation
        $this->postJson('/api/employees', [
            'full_name' => 'Tentativa Admin',
            'cpf' => '111.111.111-00',
            'phone' => '(61) 99999-0001',
            'email' => 'admin.tentativa@calazans.med.br',
            'quick_pin' => '1234',
            'password' => 'Senha123',
            'password_confirmation' => 'Senha123',
            'role' => 'admin',
            'base_salary' => 3000,
            'expected_lunch_out' => '12:00',
            'expected_clock_out' => '18:00',
            'hire_date' => '2026-12-26',
        ])->assertUnprocessable()->assertJsonValidationErrors(['role']);

        // Reject doctor creation without required registration fields (email, cpf, phone, quick_pin, password)
        $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dr. Incompleto',
            'crm' => 'CRM-DF 88888',
            'specialty' => 'Cardiologia',
        ])->assertUnprocessable()->assertJsonValidationErrors(['email', 'cpf', 'phone', 'quick_pin', 'password']);

        // Reject mismatched password confirmation
        $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dr. Senha Divergente',
            'crm' => 'CRM-DF 88889',
            'specialty' => 'Cardiologia',
            'cpf' => '111.111.111-88',
            'phone' => '(61) 99999-0009',
            'email' => 'dr.divergente@gmail.com',
            'quick_pin' => '1234',
            'password' => 'Senha123',
            'password_confirmation' => 'OutraSenha',
        ])->assertUnprocessable()->assertJsonValidationErrors(['password']);

        // Reject `admin` role on doctor creation
        $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dr. Tentativa',
            'crm' => 'CRM-DF 99999',
            'specialty' => 'Cardiologia',
            'cpf' => '111.111.111-99',
            'phone' => '(61) 99999-0002',
            'email' => 'dr.tentativa@calazans.med.br',
            'quick_pin' => '1234',
            'password' => 'Senha123',
            'password_confirmation' => 'Senha123',
            'role' => 'admin',
        ])->assertUnprocessable()->assertJsonValidationErrors(['role']);

        // Complete employee registration by admin
        $empRes = $this->postJson('/api/employees', [
            'full_name' => 'Camila Recepção',
            'cpf' => '222.222.222-22',
            'phone' => '(61) 98888-1111',
            'email' => 'camila@gmail.com',
            'quick_pin' => '2580',
            'password' => 'Camila123',
            'password_confirmation' => 'Camila123',
            'role' => 'recepcao',
            'base_salary' => 2600,
            'expected_lunch_out' => '12:00',
            'expected_clock_out' => '18:00',
            'hire_date' => '2026-12-26',
        ])->assertCreated();

        $this->assertNotNull($empRes->json('data.user_id'));
        $this->assertFalse($empRes->json('data.needs_onboarding'));
        $this->assertNull($empRes->json('data.activation_url'));

        $empUser = User::findOrFail($empRes->json('data.user_id'));
        $this->assertTrue(Hash::check('Camila123', (string) $empUser->password));
        $this->assertTrue($empUser->hasRole('recepcao'));
        $this->assertNotNull($empUser->onboarding_completed_at);
        $this->assertSame('222.222.222-22', $empUser->cpf);
        $this->assertSame('(61) 98888-1111', $empUser->phone);
        $this->assertTrue(Hash::check('2580', (string) $empUser->quick_pin_hash));

        // Complete doctor registration by admin
        $docRes = $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dra. Beatriz Silva',
            'crm' => 'CRM-DF 54321',
            'specialty' => 'Ultrassonografia',
            'cpf' => '333.333.333-33',
            'phone' => '(61) 97777-2222',
            'email' => 'beatriz@gmail.com',
            'quick_pin' => '4321',
            'password' => 'Beatriz123',
            'password_confirmation' => 'Beatriz123',
            'role' => 'medico',
        ])->assertCreated();

        $this->assertNotNull($docRes->json('data.user_id'));
        $this->assertFalse($docRes->json('data.needs_onboarding'));
        $this->assertNull($docRes->json('data.activation_url'));

        $docUser = User::findOrFail($docRes->json('data.user_id'));
        $this->assertTrue(Hash::check('Beatriz123', (string) $docUser->password));
        $this->assertTrue($docUser->hasRole('medico'));
        $this->assertNotNull($docUser->onboarding_completed_at);
        $this->assertSame('333.333.333-33', $docUser->cpf);
        $this->assertSame('(61) 97777-2222', $docUser->phone);
        $this->assertTrue(Hash::check('4321', (string) $docUser->quick_pin_hash));
    }

    public function test_admin_registered_doctor_can_login_directly_via_google_and_password_without_onboarding_screen(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        $docRes = $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dr. Gabriel Google',
            'crm' => 'CRM-DF 77777',
            'specialty' => 'Clínica Médica',
            'cpf' => '444.444.444-44',
            'phone' => '(61) 96666-3333',
            'email' => 'gabriel.med@gmail.com',
            'quick_pin' => '9876',
            'password' => 'Gabriel123',
            'password_confirmation' => 'Gabriel123',
        ])->assertCreated();

        $docUserId = (int) $docRes->json('data.user_id');

        // Login with email/password works immediately
        $this->postJson('/api/auth/login', [
            'identifier' => 'gabriel.med@gmail.com',
            'password' => 'Gabriel123',
        ])->assertOk()
            ->assertJsonPath('data.user.role', 'medico')
            ->assertJsonPath('data.user.needs_onboarding', false);

        // Simulate Google OAuth callback matching admin-registered doctor email
        $socialUser = new SocialiteUser;
        $socialUser->id = 'google-doc-12345';
        $socialUser->name = 'Dr. Gabriel Google';
        $socialUser->email = 'gabriel.med@gmail.com';

        $provider = \Mockery::mock(\Laravel\Socialite\Two\AbstractProvider::class);
        $provider->shouldReceive('stateless')->andReturnSelf();
        $provider->shouldReceive('user')->andReturn($socialUser);
        Socialite::shouldReceive('driver')->with('google')->andReturn($provider);

        $oauthState1 = app(\App\Services\AuthService::class)->issueOAuthState();
        $oauthRes = $this->withCredentials()
            ->withUnencryptedCookie(\App\Services\AuthService::OAUTH_STATE_COOKIE, $oauthState1['cookie_hash'])
            ->getJson('/api/auth/google/callback?state='.urlencode($oauthState1['state']))
            ->assertOk()
            ->assertJsonPath('data.needs_onboarding', false)
            ->assertJsonPath('data.user.role', 'medico')
            ->assertJsonPath('data.user.has_quick_pin', true)
            ->assertJsonPath('data.user.id', $docUserId);

        $token = (string) $oauthRes->json('data.token');
        $this->assertNotEmpty($token);

        // Quick PIN configured by admin works immediately after Google login
        $this->app['auth']->forgetGuards();
        $this->withHeader('Authorization', "Bearer {$token}")
            ->postJson('/api/auth/pin/verify', ['pin' => '9876'])
            ->assertOk()
            ->assertJsonPath('data.verified', true);

        // Removed complete-registration route must return 404
        $this->postJson('/api/auth/complete-registration', [])->assertNotFound();
    }

    public function test_admin_deactivation_revokes_tokens_and_blocks_login(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        $empRes = $this->postJson('/api/employees', [
            'full_name' => 'Fernanda Senha',
            'cpf' => '555.555.555-55',
            'phone' => '(61) 95555-4444',
            'email' => 'fernanda@gmail.com',
            'quick_pin' => '1357',
            'password' => 'SenhaForte123',
            'password_confirmation' => 'SenhaForte123',
            'base_salary' => 2500,
            'expected_lunch_out' => '12:00',
            'expected_clock_out' => '18:00',
            'hire_date' => '2026-12-26',
        ])->assertCreated();

        $staffId = (int) $empRes->json('data.user_id');

        $loginRes = $this->postJson('/api/auth/login', [
            'identifier' => 'fernanda@gmail.com',
            'password' => 'SenhaForte123',
        ])->assertOk()
            ->assertJsonPath('data.user.role', 'recepcao')
            ->assertJsonPath('data.user.needs_onboarding', false);

        $this->assertNotEmpty($loginRes->json('data.token'));

        // Old resend-activation route no longer exists
        $this->postJson("/api/users/{$staffId}/resend-activation")->assertNotFound();

        // Admin cannot deactivate the sole active admin
        $this->patchJson("/api/users/{$admin->id}/status", ['active' => false])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['active']);

        // Admin deactivates staff -> revokes tokens & blocks login
        $this->patchJson("/api/users/{$staffId}/status", ['active' => false])
            ->assertOk()
            ->assertJsonPath('data.active', false);

        $this->assertSame(0, User::findOrFail($staffId)->tokens()->count());

        $this->postJson('/api/auth/login', [
            'identifier' => 'fernanda@gmail.com',
            'password' => 'SenhaForte123',
        ])->assertForbidden();

        // Reactivate staff -> login works again
        $this->patchJson("/api/users/{$staffId}/status", ['active' => true])
            ->assertOk()
            ->assertJsonPath('data.active', true);

        $this->postJson('/api/auth/login', [
            'identifier' => 'fernanda@gmail.com',
            'password' => 'SenhaForte123',
        ])->assertOk();
    }

    public function test_editing_employee_and_doctor_email_syncs_user_and_google_login_keeps_same_user_and_role_without_creating_patient(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        // 1. Register technician (recepcao) with initial email
        $empRes = $this->postJson('/api/employees', [
            'full_name' => 'Eline Ribeiro',
            'cpf' => '666.666.666-66',
            'phone' => '(61) 98888-5555',
            'email' => 'eline@gmail.com',
            'quick_pin' => '1234',
            'password' => 'Eline123',
            'password_confirmation' => 'Eline123',
            'base_salary' => 2800,
            'expected_lunch_out' => '12:00',
            'expected_clock_out' => '18:00',
            'hire_date' => '2026-12-26',
        ])->assertCreated();

        $employeeId = (string) $empRes->json('data.id');
        $employeeUserId = (int) $empRes->json('data.user_id');

        // Simulate an earlier Google login on the old email
        User::where('id', $employeeUserId)->update(['google_id' => 'google-old-eline']);

        // 2. Edit technician email -> must sync BOTH employees.email and users.email and clear stale google_id
        $empUpdate = $this->putJson("/api/employees/{$employeeId}", [
            'email' => 'EllyneRibeiro@gmail.com',
        ])->assertOk();

        $empUpdate->assertJsonPath('data.email', 'ellyneribeiro@gmail.com');
        $empUser = User::findOrFail($employeeUserId);
        $this->assertSame('ellyneribeiro@gmail.com', $empUser->email);
        $this->assertNull($empUser->google_id);

        // 3. Technician logs in via Google with the NEW email -> MUST stay same user_id, role recepcao, NO patient created
        $usersCountBefore = User::count();
        $patientsCountBefore = Patient::count();

        $socialEmp = new SocialiteUser;
        $socialEmp->id = 'google-new-eline';
        $socialEmp->name = 'Eline Ribeiro Silva';
        $socialEmp->email = 'ellyneribeiro@gmail.com';

        $empProvider = \Mockery::mock(\Laravel\Socialite\Two\AbstractProvider::class);
        $empProvider->shouldReceive('stateless')->andReturnSelf();
        $empProvider->shouldReceive('user')->andReturn($socialEmp);
        Socialite::shouldReceive('driver')->with('google')->once()->andReturn($empProvider);

        $oauthState2 = app(\App\Services\AuthService::class)->issueOAuthState();
        $this->withCredentials()
            ->withUnencryptedCookie(\App\Services\AuthService::OAUTH_STATE_COOKIE, $oauthState2['cookie_hash'])
            ->getJson('/api/auth/google/callback?state='.urlencode($oauthState2['state']))
            ->assertOk()
            ->assertJsonPath('data.user.id', $employeeUserId)
            ->assertJsonPath('data.user.role', 'recepcao')
            ->assertJsonPath('data.user.email', 'ellyneribeiro@gmail.com');

        $this->assertSame($usersCountBefore, User::count());
        $this->assertSame($patientsCountBefore, Patient::count());
        $this->assertSame('google-new-eline', User::findOrFail($employeeUserId)->google_id);
        $this->assertFalse(User::findOrFail($employeeUserId)->hasRole('paciente'));

        // 4. Register doctor with initial email, then edit doctor email
        $docRes = $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dr. Anderson Calazans',
            'crm' => 'CRM-GO 10101',
            'specialty' => 'Ultrassonografia',
            'cpf' => '777.777.777-77',
            'phone' => '(61) 97777-6666',
            'email' => 'anderson@gmail.com',
            'quick_pin' => '4321',
            'password' => 'Anderson123',
            'password_confirmation' => 'Anderson123',
        ])->assertCreated();

        $doctorId = (string) $docRes->json('data.id');
        $doctorUserId = (int) $docRes->json('data.user_id');

        $docUpdate = $this->putJson("/api/schedules/doctors/{$doctorId}", [
            'email' => 'anderson.calazans@gmail.com',
        ])->assertOk();

        $docUpdate->assertJsonPath('data.email', 'anderson.calazans@gmail.com');
        $this->assertSame('anderson.calazans@gmail.com', User::findOrFail($doctorUserId)->email);

        // 5. Doctor logs in via Google with updated email -> MUST stay same user_id, role medico, NO patient created
        $usersCountBeforeDoc = User::count();
        $patientsCountBeforeDoc = Patient::count();

        $socialDoc = new SocialiteUser;
        $socialDoc->id = 'google-doc-anderson';
        $socialDoc->name = 'Anderson Calazans';
        $socialDoc->email = 'anderson.calazans@gmail.com';

        $docProvider = \Mockery::mock(\Laravel\Socialite\Two\AbstractProvider::class);
        $docProvider->shouldReceive('stateless')->andReturnSelf();
        $docProvider->shouldReceive('user')->andReturn($socialDoc);
        Socialite::shouldReceive('driver')->with('google')->once()->andReturn($docProvider);

        $oauthState3 = app(\App\Services\AuthService::class)->issueOAuthState();
        $this->withCredentials()
            ->withUnencryptedCookie(\App\Services\AuthService::OAUTH_STATE_COOKIE, $oauthState3['cookie_hash'])
            ->getJson('/api/auth/google/callback?state='.urlencode($oauthState3['state']))
            ->assertOk()
            ->assertJsonPath('data.user.id', $doctorUserId)
            ->assertJsonPath('data.user.role', 'medico')
            ->assertJsonPath('data.user.email', 'anderson.calazans@gmail.com');

        $this->assertSame($usersCountBeforeDoc, User::count());
        $this->assertSame($patientsCountBeforeDoc, Patient::count());
        $this->assertFalse(User::findOrFail($doctorUserId)->hasRole('paciente'));
    }

    public function test_google_login_for_desynced_employee_and_cleanup_of_accidental_empty_patient_while_blocking_real_conflicts(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        // Case A: Desynced legacy employee (employees.email differs from users.email) logs in via Google
        $legacyUser = $this->createUserWithRole('recepcao', [
            'name' => 'Tecnica Legada',
            'email' => 'legada.old@gmail.com',
        ]);
        Employee::create([
            'user_id' => $legacyUser->id,
            'full_name' => 'Tecnica Legada',
            'cpf' => '888.888.888-88',
            'email' => 'legada.nova@gmail.com',
            'job_title' => 'Técnico(a) de Laboratório',
            'department' => 'Recepção',
            'base_salary' => 2500,
            'daily_hours_target' => 8,
            'expected_lunch_out' => '12:00',
            'expected_clock_out' => '18:00',
            'hire_date' => '2026-12-26',
            'active' => true,
        ]);

        $socialLegacy = new SocialiteUser;
        $socialLegacy->id = 'google-legacy-emp';
        $socialLegacy->name = 'Tecnica Legada';
        $socialLegacy->email = 'legada.nova@gmail.com';

        $legacyProvider = \Mockery::mock(\Laravel\Socialite\Two\AbstractProvider::class);
        $legacyProvider->shouldReceive('stateless')->andReturnSelf();
        $legacyProvider->shouldReceive('user')->andReturn($socialLegacy);
        Socialite::shouldReceive('driver')->with('google')->once()->andReturn($legacyProvider);

        $oauthState4 = app(\App\Services\AuthService::class)->issueOAuthState();
        $this->withCredentials()
            ->withUnencryptedCookie(\App\Services\AuthService::OAUTH_STATE_COOKIE, $oauthState4['cookie_hash'])
            ->getJson('/api/auth/google/callback?state='.urlencode($oauthState4['state']))
            ->assertOk()
            ->assertJsonPath('data.user.id', $legacyUser->id)
            ->assertJsonPath('data.user.role', 'recepcao');

        $this->assertSame('legada.nova@gmail.com', $legacyUser->fresh()->email);
        $this->assertSame(0, Patient::where('email', 'legada.nova@gmail.com')->count());

        // Case B: Accidental empty Google `paciente` exists BEFORE admin edits doctor's email -> cleaned & merged
        $accidentalUser = $this->createUserWithRole('paciente', [
            'name' => 'Dra. Julia Google',
            'email' => 'julia.real@gmail.com',
            'google_id' => 'google-julia-real',
        ]);
        Patient::create([
            'user_id' => $accidentalUser->id,
            'full_name' => 'Dra. Julia Google',
            'email' => 'julia.real@gmail.com',
        ]);

        $docRes = $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dra. Julia Calazans',
            'crm' => 'CRM-GO 20202',
            'specialty' => 'Ultrassonografia',
            'cpf' => '999.999.999-99',
            'phone' => '(61) 96666-7777',
            'email' => 'julia.temp@gmail.com',
            'quick_pin' => '5678',
            'password' => 'Julia123',
            'password_confirmation' => 'Julia123',
        ])->assertCreated();

        $doctorId = (string) $docRes->json('data.id');
        $doctorUserId = (int) $docRes->json('data.user_id');

        $this->putJson("/api/schedules/doctors/{$doctorId}", [
            'email' => 'julia.real@gmail.com',
        ])->assertOk()->assertJsonPath('data.email', 'julia.real@gmail.com');

        $this->assertNull(User::find($accidentalUser->id));
        $this->assertSame(0, Patient::where('email', 'julia.real@gmail.com')->count());
        $this->assertSame('google-julia-real', User::findOrFail($doctorUserId)->google_id);

        // Case C: Real patient WITH exam history cannot have their email taken over by a doctor/employee edit
        $realPatientUser = $this->createUserWithRole('paciente', [
            'name' => 'Paciente Real',
            'email' => 'paciente.real@gmail.com',
        ]);
        $realPatient = Patient::create([
            'user_id' => $realPatientUser->id,
            'full_name' => 'Paciente Real',
            'email' => 'paciente.real@gmail.com',
        ]);
        ExamResult::create([
            'patient_id' => $realPatient->id,
            'uploaded_by' => $admin->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma',
            'exam_date' => '2026-12-30',
            'status' => ExamResult::STATUS_IN_ANALYSIS,
        ]);

        $this->putJson("/api/schedules/doctors/{$doctorId}", [
            'email' => 'paciente.real@gmail.com',
        ])->assertUnprocessable()->assertJsonValidationErrors(['email']);

        // Case D: Another professional's email is rejected with 422
        $this->putJson("/api/schedules/doctors/{$doctorId}", [
            'email' => 'legada.nova@gmail.com',
        ])->assertUnprocessable()->assertJsonValidationErrors(['email']);
    }

    public function test_user_management_excludes_patients_and_allows_admin_to_delete_users_safely(): void
    {
        $primaryAdmin = $this->createUserWithRole('admin', [
            'name' => User::DEFAULT_ADMIN_NAME,
            'email' => User::DEFAULT_ADMIN_EMAIL,
        ]);
        $secondAdmin = $this->createUserWithRole('admin', [
            'name' => 'Segundo Admin',
            'email' => 'admin2@calazans.med.br',
        ]);
        $tech = $this->createUserWithRole('recepcao', [
            'name' => 'Técnica Deletável',
            'email' => 'tecnica.del@gmail.com',
        ]);
        $patientUser = $this->createUserWithRole('paciente', [
            'name' => 'Paciente Oculto',
            'email' => 'paciente.oculto@gmail.com',
        ]);
        $patient = Patient::create([
            'user_id' => $patientUser->id,
            'full_name' => 'Paciente Oculto',
            'email' => 'paciente.oculto@gmail.com',
        ]);

        // Technician previously uploaded an exam (tests nullable FK on delete)
        $exam = ExamResult::create([
            'patient_id' => $patient->id,
            'uploaded_by' => $tech->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma',
            'exam_date' => '2026-12-30',
            'status' => ExamResult::STATUS_IN_ANALYSIS,
        ]);

        // Non-admin cannot delete users
        Sanctum::actingAs($tech);
        $this->deleteJson("/api/users/{$secondAdmin->id}")->assertForbidden();

        // Admin lists /api/users -> patients MUST NOT appear (even with ?role=paciente)
        Sanctum::actingAs($primaryAdmin);
        $listRes = $this->getJson('/api/users')->assertOk();
        $listedIds = collect($listRes->json('data'))->pluck('id')->all();

        $this->assertContains((string) $primaryAdmin->id, $listedIds);
        $this->assertContains((string) $secondAdmin->id, $listedIds);
        $this->assertContains((string) $tech->id, $listedIds);
        $this->assertNotContains((string) $patientUser->id, $listedIds);

        $this->getJson('/api/users?role=paciente')->assertOk()->assertJsonCount(0, 'data');

        // Self-deletion blocked with 422
        $this->deleteJson("/api/users/{$primaryAdmin->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['user']);

        // Default primary admin cannot be deleted even by another admin
        Sanctum::actingAs($secondAdmin);
        $this->deleteJson("/api/users/{$primaryAdmin->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['user']);

        // Admin deletes technician who uploaded an exam -> succeeds, preserves exam with uploaded_by = null
        Sanctum::actingAs($primaryAdmin);
        $this->deleteJson("/api/users/{$tech->id}")->assertOk();
        $this->assertNull(User::find($tech->id));
        $this->assertNotNull(ExamResult::find($exam->id));
        $this->assertNull(ExamResult::find($exam->id)?->uploaded_by);

        // Admin deletes secondary admin (primary admin remains active) -> succeeds
        $this->deleteJson("/api/users/{$secondAdmin->id}")->assertOk();
        $this->assertNull(User::find($secondAdmin->id));
    }
}
