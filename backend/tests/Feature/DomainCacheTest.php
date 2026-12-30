<?php

namespace Tests\Feature;

use App\Models\ExamCatalog;
use App\Models\ExamResult;
use App\Models\Patient;
use App\Models\User;
use App\Support\DomainCache;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DomainCacheTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
    }

    public function test_patient_reads_use_write_invalidated_cache_and_zero_db_queries_on_hit(): void
    {
        $admin = User::factory()->create();
        $admin->assignRole('admin');
        Sanctum::actingAs($admin);

        Patient::create(['full_name' => 'Paciente Inicial', 'cpf' => '111.111.111-11']);

        // Prime cache
        $first = $this->getJson('/api/patients')->assertOk();
        $this->assertCount(1, $first->json('data'));

        // Second identical read must serve from cache without querying `patients` table
        DB::flushQueryLog();
        DB::enableQueryLog();
        $second = $this->getJson('/api/patients')->assertOk();
        $patientQueries = collect(DB::getQueryLog())
            ->filter(fn (array $q): bool => str_contains(strtolower($q['query']), 'from "patients"') || str_contains(strtolower($q['query']), 'from patients'));
        DB::disableQueryLog();

        $this->assertCount(1, $second->json('data'));
        $this->assertCount(0, $patientQueries, 'Cached GET /api/patients should not query the patients table again.');

        // Writing a new patient must automatically bump the cache version via Observer
        $this->postJson('/api/patients', [
            'full_name' => 'Paciente Novo',
            'cpf' => '222.222.222-22',
            'birth_date' => '1990-05-10',
            'phone' => '(61) 99999-2222',
        ])->assertCreated();

        $third = $this->getJson('/api/patients')->assertOk();
        $this->assertCount(2, $third->json('data'));
    }

    public function test_financial_write_automatically_invalidates_dashboard_metrics_cache(): void
    {
        $admin = User::factory()->create();
        $admin->assignRole('admin');
        Sanctum::actingAs($admin);

        $patient = Patient::create(['full_name' => 'Maria Silva', 'cpf' => '333.333.333-33']);
        $exam = ExamCatalog::create([
            'name' => 'Ultrassom Abdominal',
            'financial_category' => 'Ultrassonografia',
            'price_cash' => 180.00,
            'price_card' => 200.00,
            'active' => true,
        ]);

        $today = now(config('app.timezone'))->toDateString();

        $before = $this->getJson("/api/dashboard/metrics?day={$today}")->assertOk();
        $this->assertEquals(0.0, $before->json('data.daily_revenue.total'));

        // Create transaction -> DomainCacheObserver bumps `finance` + dependent `dashboard`
        $this->postJson('/api/finance/transactions', [
            'patient_id' => $patient->id,
            'exam_catalog_id' => $exam->id,
            'payment_method' => 'Dinheiro',
            'transaction_date' => $today,
        ])->assertCreated();

        $after = $this->getJson("/api/dashboard/metrics?day={$today}")->assertOk();
        $this->assertEquals(180.0, $after->json('data.daily_revenue.cash'));
        $this->assertEquals(180.0, $after->json('data.daily_revenue.total'));
    }

    public function test_exam_cache_strictly_isolates_patients_by_rbac_user_scope(): void
    {
        $userA = User::factory()->create();
        $userA->assignRole('paciente');
        $patientA = Patient::create(['full_name' => 'Paciente A', 'cpf' => '444.444.444-44', 'user_id' => $userA->id]);

        $userB = User::factory()->create();
        $userB->assignRole('paciente');
        $patientB = Patient::create(['full_name' => 'Paciente B', 'cpf' => '555.555.555-55', 'user_id' => $userB->id]);

        ExamResult::create([
            'patient_id' => $patientA->id,
            'title' => 'Hemograma Exclusivo A',
            'category' => 'Laboratorial',
            'exam_date' => now()->toDateString(),
            'status' => 'Disponível',
            'released_at' => now(),
            'uploaded_by' => $userA->id,
        ]);

        ExamResult::create([
            'patient_id' => $patientB->id,
            'title' => 'Ultrassom Exclusivo B',
            'category' => 'Ultrassom',
            'exam_date' => now()->toDateString(),
            'status' => 'Disponível',
            'released_at' => now(),
            'uploaded_by' => $userB->id,
        ]);

        Sanctum::actingAs($userA);
        $resA = $this->getJson('/api/exams')->assertOk();
        $this->assertSame(['Hemograma Exclusivo A'], collect($resA->json('data'))->pluck('title')->all());

        Sanctum::actingAs($userB);
        $resB = $this->getJson('/api/exams')->assertOk();
        $this->assertSame(['Ultrassom Exclusivo B'], collect($resB->json('data'))->pluck('title')->all());
    }

    public function test_exam_open_signed_url_is_never_cached_and_records_access(): void
    {
        Storage::fake('exam_results');
        Storage::disk('exam_results')->put('p1/laudo.pdf', 'pdf-content');

        $patientUser = User::factory()->create();
        $patientUser->assignRole('paciente');
        $patient = Patient::create(['full_name' => 'Paciente Laudo', 'cpf' => '666.666.666-66', 'user_id' => $patientUser->id]);

        $exam = ExamResult::create([
            'patient_id' => $patient->id,
            'title' => 'Laudo Privado',
            'category' => 'Laboratorial',
            'exam_date' => now()->toDateString(),
            'status' => 'Disponível',
            'released_at' => now(),
            'file_path' => 'p1/laudo.pdf',
            'uploaded_by' => $patientUser->id,
        ]);

        Sanctum::actingAs($patientUser);

        $first = $this->getJson("/api/exams/{$exam->id}/open")->assertOk();
        $this->assertSame(60, $first->json('data.expires_in_seconds'));
        $this->assertNotNull($exam->fresh()->delivered_at);
        $this->assertNull($exam->fresh()->downloaded_at);

        // Second call with download=true must still hit the service and record downloaded_at (never cached)
        $this->getJson("/api/exams/{$exam->id}/open?download=1")->assertOk();
        $this->assertNotNull($exam->fresh()->downloaded_at);
    }

    public function test_login_returns_complete_user_roles_and_permissions(): void
    {
        $admin = User::factory()->create([
            'email' => 'gerente@calazans.med.br',
            'password' => 'secret1234',
        ]);
        $admin->assignRole('admin');

        $response = $this->postJson('/api/auth/login', [
            'email' => 'gerente@calazans.med.br',
            'password' => 'secret1234',
        ])->assertOk();

        $response->assertJsonStructure([
            'success',
            'data' => [
                'token',
                'token_type',
                'user' => ['id', 'name', 'email', 'role', 'roles', 'permissions', 'has_quick_pin'],
            ],
        ]);
        $this->assertSame('admin', $response->json('data.user.role'));
        $this->assertSame(['admin'], $response->json('data.user.roles'));
        $this->assertIsArray($response->json('data.user.permissions'));
        $this->assertGreaterThanOrEqual(1, app(DomainCache::class)->version(DomainCache::DOMAIN_DASHBOARD));
    }

    public function test_public_register_creates_and_links_patient_record_in_patients_table(): void
    {
        $response = $this->postJson('/api/auth/register', [
            'name' => 'Joana Pereira',
            'email' => 'joana@example.com',
            'password' => 'secret123',
        ])->assertCreated();

        $userId = $response->json('data.user.id');

        $this->assertDatabaseHas('patients', [
            'user_id' => $userId,
            'full_name' => 'Joana Pereira',
            'email' => 'joana@example.com',
        ]);

        // Pre-existing reception patient should be linked by CPF/email instead of duplicated
        $existing = Patient::create([
            'full_name' => 'Carlos Recepção',
            'cpf' => '999.888.777-66',
            'email' => 'carlos@example.com',
        ]);

        $res2 = $this->postJson('/api/auth/register', [
            'name' => 'Carlos Recepção',
            'email' => 'carlos@example.com',
            'password' => 'secret123',
            'cpf' => '999.888.777-66',
        ])->assertCreated();

        $this->assertSame($res2->json('data.user.id'), $existing->fresh()->user_id);
        $this->assertSame(1, Patient::where('email', 'carlos@example.com')->count());
    }
}
