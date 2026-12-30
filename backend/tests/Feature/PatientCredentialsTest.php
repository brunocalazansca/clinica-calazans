<?php

namespace Tests\Feature;

use App\Models\Patient;
use App\Models\User;
use App\Services\PatientCredentialService;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as SocialiteUser;
use Mockery;
use Tests\TestCase;

class PatientCredentialsTest extends TestCase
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

    public function test_patient_creation_generates_normalized_username_collision_suffixes_and_readable_password(): void
    {
        $recepcao = $this->createUserWithRole('recepcao');
        Sanctum::actingAs($recepcao);

        // 0. Reject patient creation missing required birth_date or phone
        $this->postJson('/api/patients', [
            'full_name' => 'Paciente Incompleto',
            'cpf' => '000.111.222-33',
        ])->assertUnprocessable()->assertJsonValidationErrors(['birth_date', 'phone']);

        // 1. Accents, cedilha & middle names => "joao.araujo", without email
        $res1 = $this->postJson('/api/patients', [
            'full_name' => 'João Pedro de Araújo',
            'cpf' => '111.222.333-44',
            'birth_date' => '1954-05-12',
            'phone' => '(61) 99999-1111',
        ])->assertCreated();

        $res1->assertJsonPath('data.username', 'joao.araujo');
        $res1->assertJsonPath('data.portal_credentials.username', 'joao.araujo');

        $password1 = (string) $res1->json('data.portal_credentials.password');
        $this->assertMatchesRegularExpression('/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/', $password1);
        $this->assertDoesNotMatchRegularExpression('/[0O1Il]/', $password1);

        $patient1Id = (string) $res1->json('data.id');
        $patient1 = Patient::with('user')->findOrFail($patient1Id);
        $this->assertNotNull($patient1->user);
        $this->assertNull($patient1->user->email);
        $this->assertSame('joao.araujo', $patient1->user->username);
        $this->assertTrue($patient1->user->hasRole('paciente'));
        // Never stored in plaintext
        $this->assertNotSame($password1, $patient1->user->getRawOriginal('password'));
        $this->assertTrue(Hash::check($password1, $patient1->user->password));

        // GET endpoints must NEVER leak portal_credentials
        $this->getJson("/api/patients/{$patient1Id}")
            ->assertOk()
            ->assertJsonPath('data.username', 'joao.araujo')
            ->assertJsonMissingPath('data.portal_credentials');

        // 2. Single-word name => single-word username
        $resSingle = $this->postJson('/api/patients', [
            'full_name' => 'Conceição',
            'cpf' => '222.333.444-55',
            'birth_date' => '1975-03-20',
            'phone' => '(61) 98888-2222',
        ])->assertCreated();
        $resSingle->assertJsonPath('data.username', 'conceicao');

        // 3. Collisions => maria.silva, maria.silva2, maria.silva3
        $m1 = $this->postJson('/api/patients', [
            'full_name' => 'Maria Silva',
            'cpf' => '333.444.555-01',
            'birth_date' => '1980-01-10',
            'phone' => '(61) 98888-3331',
        ])->assertCreated();
        $m2 = $this->postJson('/api/patients', [
            'full_name' => 'Maria Aparecida Silva',
            'cpf' => '333.444.555-02',
            'birth_date' => '1982-02-15',
            'phone' => '(61) 98888-3332',
        ])->assertCreated();
        $m3 = $this->postJson('/api/patients', [
            'full_name' => 'Mária da Silva',
            'cpf' => '333.444.555-03',
            'birth_date' => '1985-06-22',
            'phone' => '(61) 98888-3333',
        ])->assertCreated();

        $m1->assertJsonPath('data.username', 'maria.silva');
        $m2->assertJsonPath('data.username', 'maria.silva2');
        $m3->assertJsonPath('data.username', 'maria.silva3');
    }

    public function test_unified_login_accepts_username_cpf_masked_or_unmasked_and_email(): void
    {
        $recepcao = $this->createUserWithRole('recepcao');
        Sanctum::actingAs($recepcao);

        // Patient with email + CPF + auto-generated username
        $created = $this->postJson('/api/patients', [
            'full_name' => 'José Carlos Mendonça',
            'cpf' => '456.789.123-00',
            'birth_date' => '1988-09-14',
            'phone' => '(61) 97777-4444',
            'email' => 'jose.mendonca@exemplo.com',
        ])->assertCreated();

        $username = (string) $created->json('data.portal_credentials.username');
        $password = (string) $created->json('data.portal_credentials.password');
        $this->assertSame('jose.mendonca', $username);

        // 1. Login by username
        $this->postJson('/api/auth/login', [
            'identifier' => 'jose.mendonca',
            'password' => $password,
        ])->assertOk()
            ->assertJsonPath('data.user.username', 'jose.mendonca')
            ->assertJsonPath('data.user.role', 'paciente')
            ->assertJsonStructure(['data' => ['token']]);

        // 2. Login by CPF without mask
        $this->postJson('/api/auth/login', [
            'identifier' => '45678912300',
            'password' => $password,
        ])->assertOk()
            ->assertJsonPath('data.user.username', 'jose.mendonca');

        // 3. Login by CPF with mask
        $this->postJson('/api/auth/login', [
            'identifier' => '456.789.123-00',
            'password' => $password,
        ])->assertOk()
            ->assertJsonPath('data.user.username', 'jose.mendonca');

        // 4. Login by email via `identifier`
        $this->postJson('/api/auth/login', [
            'identifier' => 'jose.mendonca@exemplo.com',
            'password' => $password,
        ])->assertOk()
            ->assertJsonPath('data.user.email', 'jose.mendonca@exemplo.com');

        // 5. Legacy login payload using `email` field still works
        $this->postJson('/api/auth/login', [
            'email' => 'jose.mendonca@exemplo.com',
            'password' => $password,
        ])->assertOk()
            ->assertJsonPath('data.user.email', 'jose.mendonca@exemplo.com');

        // 6. Wrong password is rejected with 422
        $this->postJson('/api/auth/login', [
            'identifier' => 'jose.mendonca',
            'password' => 'WRONG999',
        ])->assertUnprocessable();
    }

    public function test_reset_portal_password_rbac_and_legacy_patient_provisioning(): void
    {
        $admin = $this->createUserWithRole('admin');
        $recepcao = $this->createUserWithRole('recepcao');
        $medico = $this->createUserWithRole('medico');
        $pacienteUser = $this->createUserWithRole('paciente');

        // Legacy patient without linked User
        $legacyPatient = Patient::create([
            'full_name' => 'Antônio Fagundes Júnior',
            'cpf' => '987.654.321-10',
            'email' => null,
            'user_id' => null,
        ]);

        // Blocked for medico (403)
        Sanctum::actingAs($medico);
        $this->postJson("/api/patients/{$legacyPatient->id}/reset-portal-password")
            ->assertForbidden();

        // Blocked for paciente (403)
        Sanctum::actingAs($pacienteUser);
        $this->postJson("/api/patients/{$legacyPatient->id}/reset-portal-password")
            ->assertForbidden();

        // Allowed for recepcao — provisions user for legacy patient
        Sanctum::actingAs($recepcao);
        $firstReset = $this->postJson("/api/patients/{$legacyPatient->id}/reset-portal-password")
            ->assertOk();

        $username = (string) $firstReset->json('data.username');
        $firstPassword = (string) $firstReset->json('data.password');
        $this->assertSame('antonio.junior', $username);
        $this->assertMatchesRegularExpression('/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/', $firstPassword);

        $legacyPatient->refresh();
        $this->assertNotNull($legacyPatient->user_id);

        // Login with first password works
        $this->postJson('/api/auth/login', [
            'identifier' => $username,
            'password' => $firstPassword,
        ])->assertOk();

        // Allowed for admin — generates new password and invalidates old one
        Sanctum::actingAs($admin);
        $secondReset = $this->postJson("/api/patients/{$legacyPatient->id}/reset-portal-password")
            ->assertOk();

        $secondPassword = (string) $secondReset->json('data.password');
        $this->assertSame($username, $secondReset->json('data.username'));
        $this->assertMatchesRegularExpression('/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/', $secondPassword);

        // Old password no longer works (assuming distinct random password; test with explicit check)
        if ($secondPassword !== $firstPassword) {
            $this->postJson('/api/auth/login', [
                'identifier' => $username,
                'password' => $firstPassword,
            ])->assertUnprocessable();
        }

        // New password works
        $this->postJson('/api/auth/login', [
            'identifier' => $username,
            'password' => $secondPassword,
        ])->assertOk();
    }

    public function test_readable_password_generator_never_produces_ambiguous_characters(): void
    {
        $service = app(PatientCredentialService::class);

        for ($i = 0; $i < 50; $i++) {
            $pwd = $service->generateReadablePassword();
            $this->assertSame(8, strlen($pwd));
            $this->assertMatchesRegularExpression('/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/', $pwd);
            $this->assertDoesNotMatchRegularExpression('/[0O1Il]/', $pwd);
        }
    }

    public function test_google_oauth_patient_receives_portal_username_and_password_available_on_exam_protocol(): void
    {
        $googleUser = Mockery::mock(SocialiteUser::class);
        $googleUser->shouldReceive('getId')->andReturn('google-patient-999');
        $googleUser->shouldReceive('getEmail')->andReturn('maria.google@gmail.com');
        $googleUser->shouldReceive('getName')->andReturn('Maria das Graças');
        $googleUser->shouldReceive('getNickname')->andReturn(null);

        $driver = Mockery::mock(\Laravel\Socialite\Two\AbstractProvider::class);
        $driver->shouldReceive('stateless')->andReturnSelf();
        $driver->shouldReceive('user')->andReturn($googleUser);
        Socialite::shouldReceive('driver')->with('google')->andReturn($driver);

        // 1. Patient signs in with Google OAuth (with valid signed state + cookie)
        $oauthState = app(\App\Services\AuthService::class)->issueOAuthState();
        $callback = $this->withCredentials()
            ->withUnencryptedCookie(\App\Services\AuthService::OAUTH_STATE_COOKIE, $oauthState['cookie_hash'])
            ->getJson('/api/auth/google/callback?state='.urlencode($oauthState['state']))
            ->assertOk();
        $callback->assertJsonPath('data.user.username', 'maria.gracas');

        $patient = Patient::whereHas('user', fn ($q) => $q->where('google_id', 'google-patient-999'))->firstOrFail();

        // 2. Reception creates an exam for this Google-registered patient => protocol includes username + password
        $recepcao = $this->createUserWithRole('recepcao');
        Sanctum::actingAs($recepcao);

        $examRes = $this->postJson('/api/exams', [
            'patient_id' => $patient->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma · Glicemia Jejum',
            'exam_date' => '2026-12-27',
            'register_in_cash' => false,
        ])->assertCreated();

        $protocolUsername = (string) $examRes->json('data.patient_username');
        $protocolPassword = (string) $examRes->json('data.patient_portal_password');

        $this->assertSame('maria.gracas', $protocolUsername);
        $this->assertMatchesRegularExpression('/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/', $protocolPassword);

        // 3. Google patient can ALSO log in with the printed username + password!
        $this->postJson('/api/auth/login', [
            'identifier' => $protocolUsername,
            'password' => $protocolPassword,
        ])->assertOk()
            ->assertJsonPath('data.user.username', 'maria.gracas')
            ->assertJsonPath('data.user.role', 'paciente');
    }
}
