<?php

namespace Tests\Feature;

use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as SocialiteUser;
use Mockery;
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
        $user = User::factory()->create($overrides);
        $user->assignRole($role);

        return $user;
    }

    public function test_admin_pre_registers_employee_and_doctor_with_activation_link_and_rejects_admin_role(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        // Reject `admin` role on employee pre-registration
        $this->postJson('/api/employees', [
            'full_name' => 'Tentativa Admin',
            'cpf' => '111.111.111-00',
            'email' => 'admin.tentativa@calazans.med.br',
            'role' => 'admin',
            'base_salary' => 3000,
            'expected_lunch_out' => '12:00',
            'expected_clock_out' => '18:00',
            'hire_date' => '2026-12-26',
        ])->assertUnprocessable()->assertJsonValidationErrors(['role']);

        // Reject `admin` role on doctor pre-registration
        $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dr. Tentativa',
            'crm' => 'CRM-DF 99999',
            'specialty' => 'Cardiologia',
            'email' => 'dr.tentativa@calazans.med.br',
            'role' => 'admin',
        ])->assertUnprocessable()->assertJsonValidationErrors(['role']);

        // Valid employee pre-registration (`recepcao`)
        $empRes = $this->postJson('/api/employees', [
            'full_name' => 'Camila Recepção',
            'cpf' => '222.222.222-22',
            'email' => 'camila@calazans.med.br',
            'role' => 'recepcao',
            'base_salary' => 2600,
            'expected_lunch_out' => '12:00',
            'expected_clock_out' => '18:00',
            'hire_date' => '2026-12-26',
        ])->assertCreated();

        $this->assertNotNull($empRes->json('data.user_id'));
        $this->assertStringContainsString('/complete-registration?token=', (string) $empRes->json('data.activation_url'));

        $empUser = User::findOrFail($empRes->json('data.user_id'));
        $this->assertNull($empUser->password);
        $this->assertTrue($empUser->hasRole('recepcao'));
        $this->assertNull($empUser->onboarding_completed_at);

        // Valid doctor pre-registration (`medico`)
        $docRes = $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dra. Beatriz Silva',
            'crm' => 'CRM-DF 54321',
            'specialty' => 'Ultrassonografia',
            'email' => 'beatriz@calazans.med.br',
            'role' => 'medico',
        ])->assertCreated();

        $this->assertNotNull($docRes->json('data.user_id'));
        $this->assertStringContainsString('/complete-registration?token=', (string) $docRes->json('data.activation_url'));

        $docUser = User::findOrFail($docRes->json('data.user_id'));
        $this->assertNull($docUser->password);
        $this->assertTrue($docUser->hasRole('medico'));
    }

    public function test_pre_registered_user_cannot_login_with_password_before_activation_and_activates_via_link(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        $empRes = $this->postJson('/api/employees', [
            'full_name' => 'Fernanda Nova',
            'cpf' => '333.333.333-33',
            'email' => 'fernanda@calazans.med.br',
            'role' => 'recepcao',
            'base_salary' => 2500,
            'expected_lunch_out' => '12:00',
            'expected_clock_out' => '18:00',
            'hire_date' => '2026-12-26',
        ])->assertCreated();

        $activationUrl = (string) $empRes->json('data.activation_url');
        parse_str((string) parse_url($activationUrl, PHP_URL_QUERY), $query);
        $token = (string) ($query['token'] ?? '');
        $this->assertNotEmpty($token);

        // First login attempt for pre-registered user redirects to complete-registration with an activation token
        $firstAttempt = $this->postJson('/api/auth/login', [
            'email' => 'fernanda@calazans.med.br',
            'password' => 'qualquersenha',
        ])->assertOk()
            ->assertJsonPath('data.first_access_required', true)
            ->assertJsonPath('data.user.role', 'recepcao');

        $token = (string) $firstAttempt->json('data.activation_token');
        $this->assertNotEmpty($token);

        // Complete registration via activation token
        $complete = $this->postJson('/api/auth/complete-registration', [
            'email' => 'fernanda@calazans.med.br',
            'token' => $token,
            'password' => 'MinhaSenha123',
            'password_confirmation' => 'MinhaSenha123',
            'cpf' => '333.333.333-33',
            'phone' => '(61) 99999-1234',
            'quick_pin' => '4829',
        ])->assertOk();

        $complete
            ->assertJsonPath('data.user.role', 'recepcao')
            ->assertJsonPath('data.user.needs_onboarding', false)
            ->assertJsonPath('data.user.has_quick_pin', true);
        $this->assertNotEmpty($complete->json('data.token'));

        // Reusing the same token must fail
        $this->postJson('/api/auth/complete-registration', [
            'email' => 'fernanda@calazans.med.br',
            'token' => $token,
            'password' => 'OutraSenha123',
            'password_confirmation' => 'OutraSenha123',
            'cpf' => '333.333.333-33',
            'phone' => '(61) 99999-1234',
            'quick_pin' => '4829',
        ])->assertUnprocessable();

        // After onboarding, wrong password must fail with 422
        $this->postJson('/api/auth/login', [
            'email' => 'fernanda@calazans.med.br',
            'password' => 'SenhaErrada',
        ])->assertUnprocessable();

        // Standard password login now works
        $this->postJson('/api/auth/login', [
            'email' => 'fernanda@calazans.med.br',
            'password' => 'MinhaSenha123',
        ])->assertOk()
            ->assertJsonPath('data.user.needs_onboarding', false);
    }

    public function test_google_oauth_links_pre_registered_doctor_preserves_role_and_completes_onboarding(): void
    {
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        $docRes = $this->postJson('/api/schedules/doctors', [
            'full_name' => 'Dr. Gabriel Google',
            'crm' => 'CRM-DF 77112',
            'specialty' => 'Clínica Médica',
            'email' => 'gabriel.doc@gmail.com',
            'role' => 'medico',
        ])->assertCreated();

        $socialUser = new SocialiteUser;
        $socialUser->id = 'google-uid-987654';
        $socialUser->name = 'Dr. Gabriel Google';
        $socialUser->email = 'gabriel.doc@gmail.com';

        $providerMock = Mockery::mock();
        $providerMock->shouldReceive('stateless')->andReturnSelf();
        $providerMock->shouldReceive('user')->andReturn($socialUser);
        Socialite::shouldReceive('driver')->with('google')->andReturn($providerMock);

        // Google callback must link google_id, PRESERVE `medico` role, and return needs_onboarding = true
        $oauth = $this->getJson('/api/auth/google/callback')->assertOk();
        $oauth
            ->assertJsonPath('data.user.role', 'medico')
            ->assertJsonPath('data.needs_onboarding', true)
            ->assertJsonPath('data.user.needs_onboarding', true);

        $sanctumToken = (string) $oauth->json('data.token');
        $this->assertNotEmpty($sanctumToken);

        $docUser = User::findOrFail($docRes->json('data.user_id'));
        $this->assertSame('google-uid-987654', $docUser->google_id);

        // Clear admin actingAs guard so Sanctum authenticates the real Bearer token returned by Google OAuth
        $this->app->make('auth')->forgetGuards();

        // Post-Google onboarding (authenticated, no password/token required)
        $this->withToken($sanctumToken)
            ->postJson('/api/auth/complete-registration', [
                'cpf' => '444.555.666-77',
                'phone' => '(61) 98888-7777',
                'quick_pin' => '9182',
            ])->assertOk()
            ->assertJsonPath('data.user.role', 'medico')
            ->assertJsonPath('data.user.needs_onboarding', false)
            ->assertJsonPath('data.user.has_quick_pin', true);

        $this->assertTrue(Hash::check('9182', (string) $docUser->fresh()->quick_pin_hash));
        $this->assertNotNull($docUser->fresh()->onboarding_completed_at);
    }

    public function test_admin_can_promote_resend_activation_and_deactivate_revoking_tokens_and_logins(): void
    {
        $admin = $this->createUserWithRole('admin', ['name' => 'Gerente Principal']);
        $staff = $this->createUserWithRole('recepcao', [
            'name' => 'Juliana Equipe',
            'email' => 'juliana@calazans.med.br',
            'password' => 'SenhaForte123',
            'active' => true,
            'onboarding_completed_at' => now(),
        ]);

        // Issue a live Sanctum token for staff
        $staffToken = $staff->createToken('spa-auth')->plainTextToken;
        $this->assertSame(1, DB::table('personal_access_tokens')->where('tokenable_id', $staff->id)->count());

        Sanctum::actingAs($admin);

        // Promote staff to admin via PATCH /api/users/{user}/role
        $this->patchJson("/api/users/{$staff->id}/role", ['role' => 'admin'])
            ->assertOk()
            ->assertJsonPath('data.role', 'admin');

        // Resend activation link
        $this->postJson("/api/users/{$staff->id}/resend-activation")
            ->assertOk()
            ->assertJsonPath('data.email', 'juliana@calazans.med.br');

        // Deactivate staff -> revokes Sanctum tokens immediately
        $this->patchJson("/api/users/{$staff->id}/status", ['active' => false])
            ->assertOk()
            ->assertJsonPath('data.active', false);

        $this->assertSame(0, DB::table('personal_access_tokens')->where('tokenable_id', $staff->id)->count());

        // Deactivated user cannot log in via password -> 403
        $this->postJson('/api/auth/login', [
            'email' => 'juliana@calazans.med.br',
            'password' => 'SenhaForte123',
        ])->assertForbidden();

        // Now admin is the sole ACTIVE admin -> cannot deactivate self -> 422
        $this->patchJson("/api/users/{$admin->id}/status", ['active' => false])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['active']);
    }
}
