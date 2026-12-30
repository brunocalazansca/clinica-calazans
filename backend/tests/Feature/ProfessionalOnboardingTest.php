<?php

namespace Tests\Feature;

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

        $oauthRes = $this->getJson('/api/auth/google/callback')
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
}
