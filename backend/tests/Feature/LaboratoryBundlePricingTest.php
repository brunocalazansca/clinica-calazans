<?php

namespace Tests\Feature;

use App\Models\ExamCatalog;
use App\Models\Patient;
use App\Models\User;
use Database\Seeders\LaboratoryExamCatalogSeeder;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LaboratoryBundlePricingTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
        $this->seed(LaboratoryExamCatalogSeeder::class);
    }

    public function test_laboratory_seeder_populates_exams_and_applies_highest_price_for_one_and_lowest_for_two_or_more(): void
    {
        $recepcao = User::factory()->create();
        $recepcao->assignRole('recepcao');
        Sanctum::actingAs($recepcao);

        $patient = Patient::create([
            'full_name' => 'Paciente Lab',
            'cpf' => '111.222.333-44',
        ]);

        $this->assertGreaterThanOrEqual(47, ExamCatalog::where('financial_category', 'Laboratorial')->count());

        $hemograma = ExamCatalog::where('name', 'Hemograma')->firstOrFail();
        $glicemia = ExamCatalog::where('name', 'Glicemia Jejum')->firstOrFail();
        $tsh = ExamCatalog::where('name', 'TSH')->firstOrFail();

        // 1 exam selected => uses higher value (Hemograma: 25.00 instead of 15.00)
        $this->postJson('/api/finance/transactions', [
            'patient_id' => $patient->id,
            'exam_catalog_ids' => [$hemograma->id],
            'payment_method' => 'Dinheiro',
            'transaction_date' => '2026-12-27',
        ])->assertCreated()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.amount', 25);

        // 2 or more exams selected => uses lower value for each (Hemograma 15 + Glicemia 15 + TSH 16)
        $bundle = $this->postJson('/api/finance/transactions', [
            'patient_id' => $patient->id,
            'exam_catalog_ids' => [$hemograma->id, $glicemia->id, $tsh->id],
            'payment_method' => 'Dinheiro',
            'transaction_date' => '2026-12-27',
        ])->assertCreated();

        $bundle
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.amount', 15)
            ->assertJsonPath('data.1.amount', 15)
            ->assertJsonPath('data.2.amount', 16);
    }
}
