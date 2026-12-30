<?php

namespace Tests\Feature;

use App\Logging\SensitiveDataSanitizerProcessor;
use App\Models\Appointment;
use App\Models\ClinicalVisit;
use App\Models\Doctor;
use App\Models\Employee;
use App\Models\ExamResult;
use App\Models\Patient;
use App\Models\SecurityAuditLog;
use App\Models\User;
use App\Services\ExamResultService;
use App\Services\SecurityAuditService;
use App\Services\UserOnboardingService;
use Database\Seeders\RoleSeeder;
use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Database\QueryException;
use Illuminate\Encryption\Encrypter;
use Illuminate\Foundation\Http\Middleware\PreventRequestForgery;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\User as SocialiteUser;
use Monolog\Level;
use Monolog\LogRecord;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

class SecurityHardeningTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);

        Route::middleware('api')->prefix('api/_test-appsec')->group(function (): void {
            Route::get('/runtime-error', function (): void {
                throw new \RuntimeException('Falha interna em /var/www/html/app/SecretService.php linha 42');
            });

            Route::get('/query-error', function (): void {
                throw new QueryException(
                    'pgsql',
                    'SELECT password, quick_pin_hash FROM users WHERE email = ?',
                    ['secret@calazans.med.br'],
                    new \PDOException('SQLSTATE[08006] host=aws-1-sa-east-1.pooler.supabase.com password=supersecret'),
                );
            });

            Route::get('/http-500', function (): void {
                throw new HttpException(500, 'Detalhe sensível da infraestrutura Redis/S3');
            });
        });
    }

    private function createUserWithRole(string $role, array $overrides = []): User
    {
        $user = User::factory()->create($overrides);
        $user->assignRole($role);

        return $user;
    }

    public function test_production_debug_false_never_leaks_stack_traces_file_paths_or_sql_details_in_api_responses(): void
    {
        config(['app.debug' => false]);

        // 1. Generic RuntimeException
        $runtimeRes = $this->getJson('/api/_test-appsec/runtime-error')
            ->assertStatus(500)
            ->assertExactJson([
                'success' => false,
                'message' => 'Ocorreu um erro interno no servidor. Tente novamente em instantes.',
                'code' => 'INTERNAL_SERVER_ERROR',
            ]);

        $rawRuntime = (string) $runtimeRes->getContent();
        $this->assertStringNotContainsString('/var/www/html', $rawRuntime);
        $this->assertStringNotContainsString('SecretService.php', $rawRuntime);
        $this->assertStringNotContainsString('trace', $rawRuntime);

        // 2. Database QueryException / PDOException
        $queryRes = $this->getJson('/api/_test-appsec/query-error')
            ->assertStatus(500)
            ->assertExactJson([
                'success' => false,
                'message' => 'Ocorreu um erro interno ao processar os dados. Tente novamente em instantes.',
                'code' => 'INTERNAL_SERVER_ERROR',
            ]);

        $rawQuery = (string) $queryRes->getContent();
        $this->assertStringNotContainsString('SQLSTATE', $rawQuery);
        $this->assertStringNotContainsString('SELECT password', $rawQuery);
        $this->assertStringNotContainsString('pooler.supabase.com', $rawQuery);
        $this->assertStringNotContainsString('supersecret', $rawQuery);

        // 3. HttpException >= 500
        $httpRes = $this->getJson('/api/_test-appsec/http-500')
            ->assertStatus(500)
            ->assertExactJson([
                'success' => false,
                'message' => 'Ocorreu um erro interno no servidor. Tente novamente em instantes.',
                'code' => 'INTERNAL_SERVER_ERROR',
            ]);

        $this->assertStringNotContainsString('Redis/S3', (string) $httpRes->getContent());
    }

    public function test_env_examples_enforce_safe_production_defaults_and_contain_no_real_secrets(): void
    {
        $backendExamplePath = base_path('.env.example');
        $frontendExamplePath = dirname(base_path()).DIRECTORY_SEPARATOR.'frontend'.DIRECTORY_SEPARATOR.'.env.example';

        $this->assertFileExists($backendExamplePath);
        $this->assertFileExists($frontendExamplePath);

        $backendEnv = (string) file_get_contents($backendExamplePath);
        $this->assertStringContainsString('APP_ENV=production', $backendEnv);
        $this->assertStringContainsString('APP_DEBUG=false', $backendEnv);
        $this->assertMatchesRegularExpression('/^APP_KEY=$/m', $backendEnv);
        $this->assertMatchesRegularExpression('/^DB_PASSWORD=$/m', $backendEnv);
        $this->assertMatchesRegularExpression('/^GOOGLE_CLIENT_SECRET=$/m', $backendEnv);
        $this->assertMatchesRegularExpression('/^AWS_ACCESS_KEY_ID=$/m', $backendEnv);
        $this->assertMatchesRegularExpression('/^AWS_SECRET_ACCESS_KEY=$/m', $backendEnv);
        $this->assertStringNotContainsString('GOCSPX-', $backendEnv);

        $frontendEnv = (string) file_get_contents($frontendExamplePath);
        $this->assertStringContainsString('VITE_API_URL=', $frontendEnv);
        $this->assertDoesNotMatchRegularExpression('/^VITE_.*(SECRET|PASSWORD|SERVICE_ROLE|APP_KEY)/mi', $frontendEnv);
    }

    public function test_reencrypt_portal_passwords_command_rotates_ciphertexts_from_previous_key_to_current_key(): void
    {
        $oldRawKey = random_bytes(32);
        $newRawKey = random_bytes(32);
        $oldEncrypter = new Encrypter($oldRawKey, 'AES-256-CBC');

        $patient = Patient::create([
            'full_name' => 'Paciente Rotação Chave',
            'cpf' => '123.456.789-01',
            'birth_date' => '1990-05-10',
            'phone' => '(61) 99999-1234',
            'portal_password_encrypted' => $oldEncrypter->encryptString('SENHA789'),
        ]);

        config([
            'app.key' => 'base64:'.base64_encode($newRawKey),
            'app.previous_keys' => ['base64:'.base64_encode($oldRawKey)],
        ]);
        app()->forgetInstance('encrypter');

        $this->artisan('security:reencrypt-portal-passwords')
            ->assertExitCode(0);

        config(['app.previous_keys' => []]);
        app()->forgetInstance('encrypter');

        $this->assertSame('SENHA789', $patient->fresh()->decryptedPortalPassword());
    }

    public function test_passwords_pins_and_lgpd_resources_enforce_hashing_and_data_minimization(): void
    {
        Storage::fake(ExamResultService::DISK);

        $admin = $this->createUserWithRole('admin');
        $recepcao = $this->createUserWithRole('recepcao', ['google_id' => 'google-secret-uid-123']);
        $medicoA = $this->createUserWithRole('medico', [
            'email' => 'dra.ana@calazans.med.br',
            'cpf' => '111.222.333-44',
            'phone' => '(61) 98888-1111',
        ]);
        $pacienteUserA = $this->createUserWithRole('paciente', ['username' => 'ana.paciente']);
        $pacienteUserB = $this->createUserWithRole('paciente', ['username' => 'bruno.outro']);

        Sanctum::actingAs($recepcao);
        $this->postJson('/api/auth/pin/setup', ['pin' => '7391'])->assertOk();

        $freshRecepcao = $recepcao->fresh();
        $this->assertStringStartsWith('$2y$', (string) $freshRecepcao->password);
        $this->assertStringStartsWith('$2y$', (string) $freshRecepcao->quick_pin_hash);
        $this->assertNotSame('7391', $freshRecepcao->quick_pin_hash);

        $serializedUser = $freshRecepcao->toArray();
        $this->assertArrayNotHasKey('password', $serializedUser);
        $this->assertArrayNotHasKey('quick_pin_hash', $serializedUser);
        $this->assertArrayNotHasKey('remember_token', $serializedUser);
        $this->assertArrayNotHasKey('google_id', $serializedUser);

        $mePayload = $this->getJson('/api/auth/me')->assertOk()->json('data');
        $this->assertArrayNotHasKey('password', $mePayload);
        $this->assertArrayNotHasKey('quick_pin_hash', $mePayload);
        $this->assertArrayNotHasKey('google_id', $mePayload);

        $doctorA = Doctor::create([
            'user_id' => $medicoA->id,
            'full_name' => 'Dra. Ana Médica',
            'crm' => 'CRM-GO 54321',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);

        // Create patient via reception -> portal_password_encrypted must be AES-encrypted in DB, never plaintext
        $createdPatientRes = $this->postJson('/api/patients', [
            'full_name' => 'Carla Portal LGPD',
            'cpf' => '707.808.909-10',
            'birth_date' => '1992-04-15',
            'phone' => '(61) 99111-2233',
        ])->assertCreated();

        $generatedPassword = (string) $createdPatientRes->json('data.portal_credentials.password');
        $this->assertNotEmpty($generatedPassword);

        $createdPatient = Patient::findOrFail($createdPatientRes->json('data.id'));
        $rawEncrypted = (string) DB::table('patients')->where('id', $createdPatient->id)->value('portal_password_encrypted');
        $this->assertNotEmpty($rawEncrypted);
        $this->assertNotSame($generatedPassword, $rawEncrypted);
        $this->assertArrayNotHasKey('portal_password_encrypted', $createdPatient->toArray());

        // Creating an exam returns patient_portal_password once for immediate protocol PDF printing...
        $examRes = $this->postJson('/api/exams', [
            'patient_id' => $createdPatient->id,
            'category' => 'Laboratorial',
            'title' => 'Hemograma LGPD',
            'register_in_cash' => false,
        ])->assertCreated();

        $examId = (string) $examRes->json('data.id');
        $this->assertSame($generatedPassword, $examRes->json('data.patient_portal_password'));

        // ...but general GET /api/exams listings MUST NEVER expose patient_portal_password!
        $examListItem = $this->getJson('/api/exams')->assertOk()->json('data.0');
        $this->assertArrayNotHasKey('patient_portal_password', $examListItem);

        // Explicit protocol fetch (?include_portal_credentials=1) returns it ONLY for staff (admin/recepcao), NEVER for medico
        $this->getJson("/api/exams/{$examId}?include_portal_credentials=1")
            ->assertOk()
            ->assertJsonPath('data.patient_portal_password', $generatedPassword);

        Sanctum::actingAs($medicoA);
        $medicoExamView = $this->getJson("/api/exams/{$examId}?include_portal_credentials=1")
            ->assertOk()
            ->json('data');
        $this->assertArrayNotHasKey('patient_portal_password', $medicoExamView);

        // DoctorResource LGPD minimization: paciente cannot see doctor's personal CPF, email, phone or user_id
        Sanctum::actingAs($pacienteUserA);
        $publicDoctors = $this->getJson('/api/schedules/doctors')->assertOk()->json('data.0');
        $this->assertSame('Dra. Ana Médica', $publicDoctors['full_name']);
        $this->assertArrayNotHasKey('cpf', $publicDoctors);
        $this->assertArrayNotHasKey('email', $publicDoctors);
        $this->assertArrayNotHasKey('phone', $publicDoctors);
        $this->assertArrayNotHasKey('user_id', $publicDoctors);

        // Admin still receives full doctor PII for management
        Sanctum::actingAs($admin);
        $adminDoctorView = $this->getJson("/api/schedules/doctors/{$doctorA->id}")->assertOk()->json('data');
        $this->assertSame('111.222.333-44', $adminDoctorView['cpf']);
        $this->assertSame('dra.ana@calazans.med.br', $adminDoctorView['email']);

        // S3 private bucket owner check: Paciente B cannot open Paciente A's released exam report
        $patientA = Patient::create([
            'user_id' => $pacienteUserA->id,
            'full_name' => 'Ana Proprietária',
            'cpf' => '808.909.101-12',
        ]);
        Patient::create([
            'user_id' => $pacienteUserB->id,
            'full_name' => 'Bruno Terceiro',
            'cpf' => '909.101.202-13',
        ]);

        Sanctum::actingAs($recepcao);
        $this->post("/api/exams/{$examId}/result", [
            'file' => UploadedFile::fake()->create('laudo.pdf', 120, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertOk();

        ExamResult::whereKey($examId)->update(['patient_id' => $patientA->id]);

        Sanctum::actingAs($pacienteUserB);
        $this->getJson("/api/exams/{$examId}/open")->assertForbidden();
        $this->getJson("/api/exams/{$examId}")->assertForbidden();
    }

    public function test_deactivated_user_bearer_token_is_blocked_mid_session_by_active_middleware(): void
    {
        $tech = $this->createUserWithRole('recepcao', [
            'email' => 'ativo.teste@calazans.med.br',
            'active' => true,
        ]);

        $plainBearer = $tech->createToken('spa-auth')->plainTextToken;

        $this->withHeader('Authorization', 'Bearer '.$plainBearer)
            ->getJson('/api/auth/me')
            ->assertOk();

        // Simulate immediate deactivation directly in DB while token still exists
        User::whereKey($tech->id)->update(['active' => false]);
        $this->app['auth']->forgetGuards();

        $this->withHeader('Authorization', 'Bearer '.$plainBearer)
            ->getJson('/api/patients')
            ->assertForbidden();

        // Token must have been revoked by EnsureUserIsActive and incident recorded
        $this->assertSame(0, $tech->tokens()->count());
        $this->assertDatabaseHas('security_audit_logs', [
            'event_type' => SecurityAuditService::EVENT_LOGIN_BLOCKED_INACTIVE,
            'user_id' => $tech->id,
        ]);
    }

    public function test_idor_and_privilege_escalation_vectors_are_blocked_across_all_roles(): void
    {
        Storage::fake(ExamResultService::DISK);

        // 1. Public registration ignores any injected role field and assigns strictly 'paciente'
        $reg = $this->postJson('/api/auth/register', [
            'name' => 'Tentativa Escalação',
            'email' => 'escalacao@teste.com',
            'password' => 'SenhaForte123',
            'role' => 'admin',
            'roles' => ['admin'],
        ])->assertCreated();

        $this->assertSame('paciente', $reg->json('data.user.role'));

        // 2. Setup two distinct doctors (Dr. A and Dr. B) + unlinked medico
        $admin = $this->createUserWithRole('admin');
        $recepcao = $this->createUserWithRole('recepcao');
        $userDocA = $this->createUserWithRole('medico');
        $userDocB = $this->createUserWithRole('medico');
        $unlinkedMedico = $this->createUserWithRole('medico');

        $docA = Doctor::create([
            'user_id' => $userDocA->id,
            'full_name' => 'Dr. Alfa',
            'crm' => 'CRM-GO 1001',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);
        $docB = Doctor::create([
            'user_id' => $userDocB->id,
            'full_name' => 'Dr. Beta',
            'crm' => 'CRM-GO 1002',
            'specialty' => 'Ultrassonografia',
            'active' => true,
        ]);
        $patient = Patient::create([
            'full_name' => 'Paciente Alvo IDOR',
            'cpf' => '321.654.987-00',
        ]);

        $appointmentDocA = Appointment::create([
            'patient_id' => $patient->id,
            'doctor_id' => $docA->id,
            'scheduled_date' => '2026-12-31',
            'scheduled_time' => '09:00',
            'exam_or_consult_type' => 'Consulta',
            'status' => 'Confirmado',
        ]);

        $ultrasoundDocA = ExamResult::create([
            'patient_id' => $patient->id,
            'doctor_id' => $docA->id,
            'uploaded_by' => $recepcao->id,
            'category' => 'Ultrassonografia',
            'title' => 'Ultrassonografia Abdominal Total',
            'exam_date' => '2026-12-30',
            'status' => 'Realizado',
        ]);

        $finalizedVisitDocA = ClinicalVisit::create([
            'patient_id' => $patient->id,
            'doctor_id' => $docA->id,
            'visit_date' => '2026-12-30',
            'chief_complaint' => 'Dor abdominal',
            'diagnosis' => 'Cólica biliar',
            'conduct' => 'Ultrassom',
            'status' => 'finalizado',
        ]);

        // Dr. B cannot view Dr. A's appointment by UUID (IDOR blocked)
        Sanctum::actingAs($userDocB);
        $this->getJson("/api/schedules/appointments/{$appointmentDocA->id}")->assertForbidden();

        // Dr. B cannot attach/overwrite report file on Dr. A's ultrasound exam (IDOR blocked)
        $this->post("/api/exams/{$ultrasoundDocA->id}/result", [
            'file' => UploadedFile::fake()->create('laudo-indevido.pdf', 100, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertForbidden();

        // Dr. B cannot create review or audited correction on Dr. A's finalized clinical visit (IDOR blocked)
        $this->postJson('/api/reviews', [
            'reviewable_type' => 'visit',
            'reviewable_id' => $finalizedVisitDocA->id,
            'comments' => 'Tentativa cruzada',
        ])->assertForbidden();

        $this->postJson('/api/corrections', [
            'correctable_type' => 'visit',
            'correctable_id' => $finalizedVisitDocA->id,
            'reason' => 'Tentativa de adulterar prontuário alheio',
            'changes' => ['diagnosis' => 'Adulterado'],
        ])->assertForbidden();

        $this->assertSame('Cólica biliar', $finalizedVisitDocA->fresh()->diagnosis);

        // Unlinked medico cannot bypass doctor ownership checks on visit/document creation
        Sanctum::actingAs($unlinkedMedico);
        $this->postJson('/api/visits', [
            'patient_id' => $patient->id,
            'doctor_id' => $docA->id,
            'chief_complaint' => 'Bypass sem vínculo',
        ])->assertForbidden();

        $this->postJson('/api/clinical-documents', [
            'patient_id' => $patient->id,
            'doctor_id' => $docA->id,
            'type' => 'receituario',
            'title' => 'Receita Bypass',
            'content' => 'Medicação',
        ])->assertForbidden();

        // Non-admin roles cannot access /api/security/audit-logs
        foreach ([$recepcao, $userDocB] as $nonAdmin) {
            Sanctum::actingAs($nonAdmin);
            $this->getJson('/api/security/audit-logs')->assertForbidden();
        }

        // Admin can access /api/security/audit-logs and sees the recorded IDOR & 403 attempts
        Sanctum::actingAs($admin);
        $auditRes = $this->getJson('/api/security/audit-logs')->assertOk();
        $events = collect($auditRes->json('data'))->pluck('event_type')->all();
        $this->assertContains(SecurityAuditService::EVENT_IDOR_BLOCKED, $events);
        $this->assertContains(SecurityAuditService::EVENT_ACCESS_FORBIDDEN, $events);
    }

    public function test_password_reset_and_activation_tokens_enforce_sha256_ttl_single_use_and_anti_enumeration(): void
    {
        $user = $this->createUserWithRole('recepcao', [
            'email' => 'recuperacao@calazans.med.br',
            'password' => 'SenhaAntiga123',
        ]);
        $user->createToken('active-session-1');
        $user->createToken('active-session-2');
        $this->assertSame(2, $user->tokens()->count());

        // 1. Unknown email returns identical generic message without reset_token_issued
        $unknownForgot = $this->postJson('/api/auth/forgot-password', [
            'email' => 'nao.existe@calazans.med.br',
        ])->assertOk();
        $this->assertArrayNotHasKey('reset_token_issued', $unknownForgot->json('data'));
        $this->assertArrayNotHasKey('dev_token', $unknownForgot->json('data'));

        // 2. Known email stores SHA-256 hex digest (never plaintext)
        $knownForgot = $this->postJson('/api/auth/forgot-password', [
            'email' => 'recuperacao@calazans.med.br',
        ])->assertOk();
        $this->assertArrayNotHasKey('reset_token_issued', $knownForgot->json('data'));

        $plainResetToken = (string) $knownForgot->json('data.dev_token');
        $this->assertSame(64, strlen($plainResetToken));

        $storedHash = (string) DB::table('password_reset_tokens')
            ->where('email', 'recuperacao@calazans.med.br')
            ->value('token');
        $this->assertNotSame($plainResetToken, $storedHash);
        $this->assertSame(hash('sha256', $plainResetToken), $storedHash);

        // 3. After 31 minutes (> 30 min TTL), token is rejected and purged
        $this->travel(31)->minutes();
        $this->postJson('/api/auth/reset-password', [
            'email' => 'recuperacao@calazans.med.br',
            'token' => $plainResetToken,
            'password' => 'NovaSenhaSegura123',
        ])->assertUnprocessable()->assertJsonValidationErrors(['token']);

        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'recuperacao@calazans.med.br',
        ]);

        // Advance past the 1-minute auth-password-reset (3/min) rate-limit window before testing fresh token + replay
        $this->travel(2)->minutes();

        // 4. Fresh token used within 30 minutes resets password, revokes all Sanctum tokens, and cannot be reused
        $freshForgot = $this->postJson('/api/auth/forgot-password', [
            'email' => 'recuperacao@calazans.med.br',
        ])->assertOk();
        $freshToken = (string) $freshForgot->json('data.dev_token');

        $this->postJson('/api/auth/reset-password', [
            'email' => 'recuperacao@calazans.med.br',
            'token' => $freshToken,
            'password' => 'NovaSenhaValida999',
        ])->assertOk();

        $this->assertSame(0, $user->tokens()->count());
        $this->assertDatabaseMissing('password_reset_tokens', [
            'email' => 'recuperacao@calazans.med.br',
        ]);

        // Replay of the consumed token fails immediately
        $this->postJson('/api/auth/reset-password', [
            'email' => 'recuperacao@calazans.med.br',
            'token' => $freshToken,
            'password' => 'OutraSenha123',
        ])->assertUnprocessable()->assertJsonValidationErrors(['token']);

        // 5. Professional activation token (48h TTL, SHA-256 hash, single-use)
        $onboarding = app(UserOnboardingService::class);
        $proUser = $this->createUserWithRole('medico', [
            'email' => 'dr.convite@calazans.med.br',
            'password' => null,
        ]);

        $activationToken = $onboarding->issueActivationToken($proUser);
        $storedActivationHash = (string) DB::table('user_activation_tokens')
            ->where('email', 'dr.convite@calazans.med.br')
            ->value('token_hash');
        $this->assertSame(hash('sha256', $activationToken), $storedActivationHash);

        // Expired after 49 hours (> 48h TTL)
        $this->travel(49)->hours();
        try {
            $onboarding->consumeActivationToken('dr.convite@calazans.med.br', $activationToken, 'SenhaMed123');
            $this->fail('Token de ativação expirado deveria falhar.');
        } catch (\Illuminate\Validation\ValidationException $e) {
            $this->assertArrayHasKey('token', $e->errors());
        }
        $this->travelBack();

        // Fresh activation token succeeds once and rejects replay
        $validActivation = $onboarding->issueActivationToken($proUser);
        $activated = $onboarding->consumeActivationToken('dr.convite@calazans.med.br', $validActivation, 'SenhaMed456', '8520');
        $this->assertNotNull($activated->onboarding_completed_at);
        $this->assertDatabaseMissing('user_activation_tokens', ['email' => 'dr.convite@calazans.med.br']);

        $this->expectException(\Illuminate\Validation\ValidationException::class);
        $onboarding->consumeActivationToken('dr.convite@calazans.med.br', $validActivation, 'ReplaySenha789');
    }

    public function test_security_monitoring_records_suspicious_and_admin_events_and_sanitizes_logs(): void
    {
        $admin = $this->createUserWithRole('admin', ['name' => 'Admin Auditor']);
        $admin2 = $this->createUserWithRole('admin', ['name' => 'Admin Backup']);
        $targetUser = $this->createUserWithRole('recepcao', [
            'email' => 'alvo.monitoramento@calazans.med.br',
            'cpf' => '123.456.789-00',
            'password' => 'SenhaCorreta123',
        ]);

        $employee = Employee::create([
            'user_id' => $targetUser->id,
            'full_name' => 'Técnica Monitorada',
            'cpf' => '123.456.789-00',
            'job_title' => 'Técnico(a) de Laboratório',
            'department' => 'Recepção',
            'base_salary' => 2500,
            'hire_date' => '2026-01-10',
            'active' => true,
        ]);

        $patient = Patient::create([
            'full_name' => 'Paciente Monitorado',
            'cpf' => '444.555.666-77',
            'birth_date' => '1988-08-08',
            'phone' => '(61) 98888-7777',
        ]);

        // 1. 3 consecutive failed logins escalate to critical auth.login_repeated_failures without logging CPF or password
        for ($i = 0; $i < 3; $i++) {
            $this->postJson('/api/auth/login', [
                'identifier' => '123.456.789-00',
                'password' => 'TentativaErradaSuperSecreta99',
            ])->assertUnprocessable();
        }

        $this->assertDatabaseHas('security_audit_logs', [
            'event_type' => SecurityAuditService::EVENT_LOGIN_REPEATED_FAILURES,
            'severity' => SecurityAuditLog::SEVERITY_CRITICAL,
        ]);

        // 2. Failed quick PIN verification logs auth.pin_failed without the PIN value
        Sanctum::actingAs($targetUser);
        $this->postJson('/api/auth/pin/setup', ['pin' => '2468'])->assertOk();
        $this->postJson('/api/auth/pin/verify', ['pin' => '9999'])->assertUnprocessable();

        $this->assertDatabaseHas('security_audit_logs', [
            'event_type' => SecurityAuditService::EVENT_PIN_FAILED,
            'user_id' => $targetUser->id,
        ]);

        // 3. Sensitive administrative actions: role change, status change, portal password reset, manual time adjustment, clinical correction
        Sanctum::actingAs($admin);
        $this->putJson("/api/users/{$targetUser->id}/role", ['role' => 'medico'])->assertOk();
        $this->patchJson("/api/users/{$targetUser->id}/status", ['active' => false])->assertOk();
        $this->postJson("/api/patients/{$patient->id}/reset-portal-password")->assertOk();
        $this->postJson('/api/time-tracking/adjust', [
            'employee_id' => $employee->id,
            'entry_date' => '2026-12-29',
            'clock_in' => '08:00',
            'lunch_out' => '12:00',
            'lunch_in' => '13:00',
            'clock_out' => '18:30',
            'notes' => 'Ajuste auditado pela gerência',
        ])->assertOk();

        $doctor = Doctor::create([
            'user_id' => $admin2->id,
            'full_name' => 'Dr. Admin Médico',
            'crm' => 'CRM-GO 9988',
            'specialty' => 'Clínica Médica',
            'active' => true,
        ]);
        $visit = ClinicalVisit::create([
            'patient_id' => $patient->id,
            'doctor_id' => $doctor->id,
            'visit_date' => '2026-12-29',
            'diagnosis' => 'Diagnóstico Sigiloso Inicial',
            'status' => 'finalizado',
        ]);

        $this->postJson('/api/corrections', [
            'correctable_type' => 'visit',
            'correctable_id' => $visit->id,
            'reason' => 'Retificação clínica',
            'changes' => ['diagnosis' => 'Diagnóstico Sigiloso Retificado LGPD'],
        ])->assertCreated();

        foreach ([
            SecurityAuditService::EVENT_USER_ROLE_CHANGED,
            SecurityAuditService::EVENT_USER_STATUS_CHANGED,
            SecurityAuditService::EVENT_PATIENT_PORTAL_PASSWORD_RESET,
            SecurityAuditService::EVENT_TIME_ENTRY_ADJUSTED,
            SecurityAuditService::EVENT_RECORD_CORRECTION_APPLIED,
        ] as $expectedEvent) {
            $this->assertDatabaseHas('security_audit_logs', ['event_type' => $expectedEvent]);
        }

        // Verify zero sensitive data (passwords, PINs, full CPFs, clinical diagnosis text) in security_audit_logs
        $allPayloads = json_encode(SecurityAuditLog::all()->pluck('metadata')->all(), JSON_UNESCAPED_UNICODE);
        $this->assertIsString($allPayloads);
        $this->assertStringNotContainsString('TentativaErradaSuperSecreta99', $allPayloads);
        $this->assertStringNotContainsString('123.456.789-00', $allPayloads);
        $this->assertStringNotContainsString('9999', $allPayloads);
        $this->assertStringNotContainsString('Diagnóstico Sigiloso', $allPayloads);

        // Verify Monolog processor masks Bearer tokens, CPFs, passwords, and clinical context fields
        $processor = new SensitiveDataSanitizerProcessor;
        $record = new LogRecord(
            datetime: new \DateTimeImmutable,
            channel: 'single',
            level: Level::Error,
            message: 'Falha com Authorization: Bearer 15|abcDEF123secretToken para CPF 123.456.789-00 password=MinhaSenha123',
            context: [
                'password' => 'MinhaSenha123',
                'pin' => '4829',
                'cpf' => '123.456.789-00',
                'diagnosis' => 'Conteúdo clínico sensível',
                'safe_field' => 'ok',
            ],
        );
        $sanitized = $processor($record);
        $this->assertStringNotContainsString('abcDEF123secretToken', $sanitized->message);
        $this->assertStringNotContainsString('123.456.789-00', $sanitized->message);
        $this->assertStringNotContainsString('MinhaSenha123', $sanitized->message);
        $this->assertSame('[REDACTED]', $sanitized->context['password']);
        $this->assertSame('[REDACTED]', $sanitized->context['pin']);
        $this->assertSame('[REDACTED]', $sanitized->context['cpf']);
        $this->assertSame('[REDACTED]', $sanitized->context['diagnosis']);
        $this->assertSame('ok', $sanitized->context['safe_field']);

        // Verify Artisan CLI command runs cleanly
        $this->artisan('security:audit-logs --limit=10')
            ->assertExitCode(0);

        // 4. Trigger 429 rate limiting on /api/auth/forgot-password (> 3/min per IP + email) and confirm 429 audit log
        for ($i = 0; $i < 3; $i++) {
            $this->postJson('/api/auth/forgot-password', ['email' => 'rate-same@calazans.med.br'])
                ->assertOk();
        }
        $rateRes = $this->postJson('/api/auth/forgot-password', ['email' => 'rate-same@calazans.med.br'])
            ->assertStatus(429)
            ->assertJsonPath('code', 'TOO_MANY_REQUESTS');

        $this->assertNotNull($rateRes->headers->get('Retry-After'));

        $this->assertDatabaseHas('security_audit_logs', [
            'event_type' => SecurityAuditService::EVENT_RATE_LIMITED,
        ]);
    }

    public function test_force_https_and_security_headers_enforce_transport_hsts_cache_control_and_vercel_csp(): void
    {
        config(['app.force_https' => true]);

        // 1. Internal container healthchecks remain reachable over plain HTTP inside Railway/Docker network
        $this->getJson('/api/health')
            ->assertOk()
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->assertHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
            ->assertHeaderMissing('Strict-Transport-Security')
            ->assertHeaderMissing('X-Powered-By');

        $this->get('/up')->assertOk();

        // 2. Plain HTTP API calls are rejected with 403 HTTPS_REQUIRED (never leaking data over cleartext)
        $this->getJson('/api/patients')
            ->assertStatus(403)
            ->assertJsonPath('code', 'HTTPS_REQUIRED')
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeaderMissing('Strict-Transport-Security');

        // 3. Plain HTTP browser navigation to web route redirects 301 to https://
        $webRedirect = $this->get('/');
        $webRedirect->assertStatus(301);
        $this->assertStringStartsWith('https://', (string) $webRedirect->headers->get('Location'));

        // 4. Reverse proxy X-Forwarded-Proto: https succeeds without redirect loop and attaches HSTS + no-store
        $admin = $this->createUserWithRole('admin');
        Sanctum::actingAs($admin);

        $httpsRes = $this->withHeader('X-Forwarded-Proto', 'https')
            ->getJson('/api/patients')
            ->assertOk()
            ->assertHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload')
            ->assertHeader('X-Content-Type-Options', 'nosniff')
            ->assertHeader('X-Frame-Options', 'DENY')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->assertHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
            ->assertHeader('Pragma', 'no-cache');

        $cacheControl = (string) $httpsRes->headers->get('Cache-Control');
        $this->assertStringContainsString('no-store', $cacheControl);
        $this->assertStringContainsString('private', $cacheControl);

        // 5. Validate frontend/vercel.json security headers & Content-Security-Policy
        $vercelPath = dirname(base_path()).DIRECTORY_SEPARATOR.'frontend'.DIRECTORY_SEPARATOR.'vercel.json';
        $this->assertFileExists($vercelPath);
        /** @var array<string, mixed> $vercelConfig */
        $vercelConfig = json_decode((string) file_get_contents($vercelPath), true, 512, JSON_THROW_ON_ERROR);

        $globalHeaders = collect($vercelConfig['headers'][0]['headers'] ?? [])
            ->pluck('value', 'key')
            ->all();

        $this->assertSame('nosniff', $globalHeaders['X-Content-Type-Options'] ?? null);
        $this->assertSame('DENY', $globalHeaders['X-Frame-Options'] ?? null);
        $this->assertSame('strict-origin-when-cross-origin', $globalHeaders['Referrer-Policy'] ?? null);
        $this->assertSame('camera=(), microphone=(), geolocation=(), payment=()', $globalHeaders['Permissions-Policy'] ?? null);
        $this->assertSame('max-age=31536000; includeSubDomains; preload', $globalHeaders['Strict-Transport-Security'] ?? null);

        $csp = (string) ($globalHeaders['Content-Security-Policy'] ?? '');
        $this->assertStringContainsString("default-src 'self'", $csp);
        $this->assertStringContainsString("script-src 'self'", $csp);
        $this->assertStringNotContainsString("script-src 'self' 'unsafe-inline'", $csp);
        $this->assertStringNotContainsString("'unsafe-eval'", $csp);
        $this->assertStringContainsString('https://*.up.railway.app', $csp);
        $this->assertStringContainsString('https://*.supabase.co', $csp);
        $this->assertStringContainsString('https://accounts.google.com', $csp);
        $this->assertStringContainsString("frame-src 'self' blob:", $csp);
        $this->assertStringContainsString("object-src 'self' blob:", $csp);
    }

    public function test_cors_cookies_sanctum_bearer_isolation_and_google_oauth_state_csrf_protection(): void
    {
        // 1. CORS configuration rejects wildcards and restricts methods, headers, and origins
        $allowedOrigins = (array) config('cors.allowed_origins');
        $this->assertNotContains('*', $allowedOrigins);
        $this->assertSame([], config('cors.allowed_origins_patterns'));
        $this->assertSame(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], config('cors.allowed_methods'));
        $this->assertSame(
            ['Authorization', 'Content-Type', 'Accept', 'X-Requested-With', 'X-CSRF-TOKEN'],
            config('cors.allowed_headers'),
        );
        $this->assertSame(86400, config('cors.max_age'));

        config(['cors.allowed_origins' => ['https://clinica-calazans.vercel.app']]);

        $evilPreflight = $this->call('OPTIONS', '/api/patients', [], [], [], [
            'HTTP_ORIGIN' => 'https://evil-attacker.example',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'GET',
        ]);
        $this->assertNotSame(
            'https://evil-attacker.example',
            $evilPreflight->headers->get('Access-Control-Allow-Origin'),
        );

        $trustedPreflight = $this->call('OPTIONS', '/api/patients', [], [], [], [
            'HTTP_ORIGIN' => 'https://clinica-calazans.vercel.app',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'GET',
        ]);
        $this->assertSame(
            'https://clinica-calazans.vercel.app',
            $trustedPreflight->headers->get('Access-Control-Allow-Origin'),
        );
        $this->assertSame('86400', $trustedPreflight->headers->get('Access-Control-Max-Age'));

        // 2. Session cookies & Web CSRF middleware & Sanctum strict Bearer-only (zero cookie fallback on API)
        $this->assertTrue((bool) config('session.http_only'));
        $this->assertTrue((bool) config('session.encrypt'));
        $this->assertSame('lax', config('session.same_site'));
        $this->assertSame([], config('sanctum.guard'));

        $webMiddleware = app('router')->getMiddlewareGroups()['web'] ?? [];
        $this->assertContains(EncryptCookies::class, $webMiddleware);
        $this->assertContains(PreventRequestForgery::class, $webMiddleware);

        $apiMiddleware = app('router')->getMiddlewareGroups()['api'] ?? [];
        $this->assertNotContains(\Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful::class, $apiMiddleware);

        $staffUser = $this->createUserWithRole('admin');
        $this->actingAs($staffUser, 'web');
        // Because sanctum.guard is [], an authenticated web session cookie WITHOUT a Bearer token CANNOT access /api/*
        $this->getJson('/api/patients')->assertUnauthorized();
        $this->app['auth']->forgetGuards();

        // 3. Google OAuth CSRF state protection + cookie binding + single-use + anti-Open Redirect
        config([
            'app.frontend_url' => 'https://clinica-calazans.vercel.app',
            'services.google.client_id' => 'test-google-client-id',
            'services.google.client_secret' => 'test-google-client-secret',
        ]);

        // 3a. Missing state -> 403 + logged
        $this->getJson('/api/auth/google/callback')->assertForbidden();

        // 3b. Valid signed state BUT missing/mismatched browser cookie (Login CSRF attempt from attacker's flow) -> 403
        $attackerIssued = app(\App\Services\AuthService::class)->issueOAuthState();
        $this->withCredentials()
            ->withUnencryptedCookie(\App\Services\AuthService::OAUTH_STATE_COOKIE, hash('sha256', 'victim-different-browser'))
            ->getJson('/api/auth/google/callback?state='.urlencode($attackerIssued['state']))
            ->assertForbidden();

        // 3c. Expired state (> 10 minutes) -> 403
        $expiredIssued = app(\App\Services\AuthService::class)->issueOAuthState();
        $this->travel(11)->minutes();
        $this->withCredentials()
            ->withUnencryptedCookie(\App\Services\AuthService::OAUTH_STATE_COOKIE, $expiredIssued['cookie_hash'])
            ->getJson('/api/auth/google/callback?state='.urlencode($expiredIssued['state']))
            ->assertForbidden();
        $this->travelBack();

        // 3d. Valid state + matching browser cookie succeeds ONCE, redirects strictly to FRONTEND_URL (ignoring ?redirect=evil), and blocks replay
        $socialUser = new SocialiteUser;
        $socialUser->id = 'google-csrf-ok-1';
        $socialUser->name = 'Paciente OAuth Seguro';
        $socialUser->email = 'oauth.seguro@gmail.com';

        $provider = \Mockery::mock(\Laravel\Socialite\Two\AbstractProvider::class);
        $provider->shouldReceive('stateless')->andReturnSelf();
        $provider->shouldReceive('user')->andReturn($socialUser);
        Socialite::shouldReceive('driver')->with('google')->andReturn($provider);

        $validIssued = app(\App\Services\AuthService::class)->issueOAuthState();
        $redirectCallback = $this->withUnencryptedCookie(\App\Services\AuthService::OAUTH_STATE_COOKIE, $validIssued['cookie_hash'])
            ->get('/api/auth/google/callback?state='.urlencode($validIssued['state']).'&redirect=https://evil-phishing.example');

        $redirectCallback->assertRedirect();
        $location = (string) $redirectCallback->headers->get('Location');
        $this->assertStringStartsWith('https://clinica-calazans.vercel.app/entrar#token=', $location);
        $this->assertStringNotContainsString('evil-phishing.example', $location);

        // Replaying the exact same state + cookie fails immediately (single-use)
        $this->withCredentials()
            ->withUnencryptedCookie(\App\Services\AuthService::OAUTH_STATE_COOKIE, $validIssued['cookie_hash'])
            ->getJson('/api/auth/google/callback?state='.urlencode($validIssued['state']))
            ->assertForbidden();

        $this->assertDatabaseHas('security_audit_logs', [
            'event_type' => SecurityAuditService::EVENT_OAUTH_STATE_FAILED,
        ]);
    }

    public function test_named_rate_limiters_enforce_login_register_pin_upload_and_general_quotas(): void
    {
        // 1. auth-login: 5 attempts/min per IP + identifier -> 6th returns 429
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/login', [
                'identifier' => 'bruteforce@calazans.med.br',
                'password' => 'errada',
            ])->assertUnprocessable();
        }
        $this->postJson('/api/auth/login', [
            'identifier' => 'bruteforce@calazans.med.br',
            'password' => 'errada',
        ])->assertStatus(429)->assertJsonPath('code', 'TOO_MANY_REQUESTS');

        // Different identifier from same IP is tracked independently under identifier|ip
        $this->postJson('/api/auth/login', [
            'identifier' => 'outro.usuario@calazans.med.br',
            'password' => 'errada',
        ])->assertUnprocessable();

        // 2. auth-register: 5 attempts/hour per IP -> 6th returns 429
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/register', [
                'name' => "Cadastro {$i}",
                'email' => "cadastro.rate.{$i}@teste.com",
                'password' => 'SenhaValida123',
            ])->assertCreated();
        }
        $this->postJson('/api/auth/register', [
            'name' => 'Cadastro Excedente',
            'email' => 'cadastro.rate.overflow@teste.com',
            'password' => 'SenhaValida123',
        ])->assertStatus(429)->assertJsonPath('code', 'TOO_MANY_REQUESTS');

        // 3. auth-pin: 5 attempts/min per user + IP -> 6th returns 429
        $tech = $this->createUserWithRole('recepcao');
        Sanctum::actingAs($tech);

        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/auth/pin/verify', ['pin' => '0000'])->assertUnprocessable();
        }
        $this->postJson('/api/auth/pin/verify', ['pin' => '0000'])
            ->assertStatus(429)
            ->assertJsonPath('code', 'TOO_MANY_REQUESTS');

        // 4. Verify 'uploads' and 'api-general' limiters are registered with expected quotas
        $this->assertNotNull(RateLimiter::limiter('uploads'));
        $this->assertNotNull(RateLimiter::limiter('api-general'));

        $uploadLimit = (RateLimiter::limiter('uploads'))(request()->setUserResolver(static fn () => $tech));
        $this->assertSame(20, $uploadLimit->maxAttempts);

        $authGeneralLimit = (RateLimiter::limiter('api-general'))(request()->setUserResolver(static fn () => $tech));
        $this->assertSame(120, $authGeneralLimit->maxAttempts);

        $guestGeneralLimit = (RateLimiter::limiter('api-general'))(request()->setUserResolver(static fn () => null));
        $this->assertSame(60, $guestGeneralLimit->maxAttempts);
    }
}
