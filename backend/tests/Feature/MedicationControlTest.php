<?php

namespace Tests\Feature;

use App\Models\FinancialTransaction;
use App\Models\Medication;
use App\Models\MedicationMovement;
use App\Models\Patient;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class MedicationControlTest extends TestCase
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

    public function test_medication_crud_movements_stock_validation_summary_and_rbac(): void
    {
        $admin = $this->createUserWithRole('admin', ['name' => 'Gerente Admin']);
        $recepcao = $this->createUserWithRole('recepcao', ['name' => 'Ana Recepção']);
        $medico = $this->createUserWithRole('medico', ['name' => 'Dr. Carlos']);
        $paciente = $this->createUserWithRole('paciente');

        $patient = Patient::create([
            'full_name' => 'Paciente Teste',
            'cpf' => '111.222.333-44',
        ]);

        // 1. Paciente is forbidden from all medication endpoints
        Sanctum::actingAs($paciente);
        $this->getJson('/api/medications')->assertForbidden();
        $this->getJson('/api/medications/summary')->assertForbidden();
        $this->getJson('/api/medications/movements')->assertForbidden();
        $this->postJson('/api/medications', ['name' => 'X', 'unit' => 'frasco', 'unit_price' => 10])->assertForbidden();
        $this->postJson('/api/medications/movements', [])->assertForbidden();

        // 2. Reception creates a medication (initial stock 0 => stock_status = zerado)
        Sanctum::actingAs($recepcao);
        $created = $this->postJson('/api/medications', [
            'name' => 'Gel Condutor Ultrassom 1L',
            'description' => 'Gel incolor para exames de ultrassonografia',
            'unit' => 'frasco',
            'min_stock' => 5,
            'unit_price' => 18.50,
        ])->assertCreated();

        $medId = (string) $created->json('data.id');
        $created
            ->assertJsonPath('data.current_stock', 0)
            ->assertJsonPath('data.stock_status', 'zerado')
            ->assertJsonPath('data.unit_price', 18.5);

        // Filter by stock_status=zerado returns it
        $this->getJson('/api/medications?stock_status=zerado')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $medId);

        // 3. Exit on 0 stock MUST fail with 422 ("Estoque insuficiente para esta saída")
        $this->postJson('/api/medications/movements', [
            'medication_id' => $medId,
            'type' => 'saida',
            'quantity' => 2,
            'reason' => 'Uso em ultrassom',
        ])->assertUnprocessable()
            ->assertJsonPath('errors.quantity.0', 'Estoque insuficiente para esta saída');

        // 4. Entry movement updates stock (+10), updates unit_price (20.00), calculates total_price (200.00), records user_id
        $entry = $this->postJson('/api/medications/movements', [
            'medication_id' => $medId,
            'type' => 'entrada',
            'quantity' => 10,
            'unit_price' => 20.00,
            'movement_at' => now(config('app.timezone'))->format('Y-m-d').' 09:30:00',
            'batch_number' => 'LOTE-2026-A',
            'expiration_date' => '2027-12-31',
            'reason' => 'Compra fornecedor MedSupply',
        ])->assertCreated();

        $entry
            ->assertJsonPath('data.type', 'entrada')
            ->assertJsonPath('data.quantity', 10)
            ->assertJsonPath('data.unit_price', 20)
            ->assertJsonPath('data.total_price', 200)
            ->assertJsonPath('data.batch_number', 'LOTE-2026-A')
            ->assertJsonPath('data.user_id', $recepcao->id)
            ->assertJsonPath('data.user_name', 'Ana Recepção');

        $this->assertSame(10, Medication::findOrFail($medId)->current_stock);
        $this->assertSame(20.0, Medication::findOrFail($medId)->unit_price);

        // 5. Medico registers an exit (-6) linked to patient => remaining stock 4 (<= min_stock 5 => baixo), uses current price 20.00 => total 120.00
        Sanctum::actingAs($medico);
        $exit = $this->postJson('/api/medications/movements', [
            'medication_id' => $medId,
            'type' => 'saida',
            'quantity' => 6,
            'reason' => 'Uso em procedimento de ultrassonografia',
            'patient_id' => $patient->id,
        ])->assertCreated();

        $exit
            ->assertJsonPath('data.type', 'saida')
            ->assertJsonPath('data.quantity', 6)
            ->assertJsonPath('data.unit_price', 20)
            ->assertJsonPath('data.total_price', 120)
            ->assertJsonPath('data.patient_id', $patient->id)
            ->assertJsonPath('data.patient_name', 'Paciente Teste')
            ->assertJsonPath('data.user_id', $medico->id);

        // Attempting exit of 5 when only 4 remain => 422
        $this->postJson('/api/medications/movements', [
            'medication_id' => $medId,
            'type' => 'saida',
            'quantity' => 5,
        ])->assertUnprocessable();

        // Filter stock_status=baixo finds the medication (4 <= 5)
        $this->getJson('/api/medications?stock_status=baixo')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.current_stock', 4)
            ->assertJsonPath('data.0.stock_status', 'baixo');

        // 6. Summary KPIs (4 units * 20.00 = 80.00 stock value, 1 low stock, 10 entries / 6 exits)
        Sanctum::actingAs($admin);
        $this->getJson('/api/medications/summary')
            ->assertOk()
            ->assertJsonPath('data.total_medications', 1)
            ->assertJsonPath('data.low_stock_count', 1)
            ->assertJsonPath('data.zero_stock_count', 0)
            ->assertJsonPath('data.critical_stock_count', 1)
            ->assertJsonPath('data.total_stock_value', 80)
            ->assertJsonPath('data.monthly_entries_quantity', 10)
            ->assertJsonPath('data.monthly_exits_quantity', 6);

        // 7. Movements history filter by type=saida
        $this->getJson("/api/medications/movements?medication_id={$medId}&type=saida")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.type', 'saida');

        // 8. Deleting medication with movement history deactivates it instead of breaking FK history
        $this->deleteJson("/api/medications/{$medId}")
            ->assertOk()
            ->assertJsonPath('data.deactivated', true);

        $this->assertFalse(Medication::findOrFail($medId)->active);
        $this->getJson('/api/medications')->assertOk()->assertJsonCount(0, 'data');

        // 9. Deleting medication WITHOUT movements physically deletes it
        $temp = $this->postJson('/api/medications', [
            'name' => 'Soro Fisiológico 500ml',
            'unit' => 'frasco',
            'unit_price' => 7.50,
        ])->assertCreated();

        $this->deleteJson('/api/medications/'.$temp->json('data.id'))
            ->assertOk()
            ->assertJsonPath('data.deleted', true);
    }

    public function test_internal_use_vs_sale_filtering_movement_inheritance_summary_and_cash_isolation(): void
    {
        $admin = $this->createUserWithRole('admin', ['name' => 'Gerente Admin']);
        Sanctum::actingAs($admin);

        // 1. Create a sale medication (default is_internal_use = false) and an internal-use material (true)
        // Sale item with price 0 or missing must fail with 422
        $this->postJson('/api/medications', [
            'name' => 'Sem Preço Venda',
            'unit' => 'caixa',
            'unit_price' => 0,
            'is_internal_use' => false,
        ])->assertUnprocessable()->assertJsonValidationErrors(['unit_price']);

        // Internal-use item without price is allowed (defaults to 0)
        $noPriceInternal = $this->postJson('/api/medications', [
            'name' => 'Álcool 70% 1L',
            'unit' => 'frasco',
            'is_internal_use' => true,
        ])->assertCreated();
        $noPriceInternal
            ->assertJsonPath('data.is_internal_use', true)
            ->assertJsonPath('data.unit_price', 0);
        $this->deleteJson('/api/medications/'.$noPriceInternal->json('data.id'))->assertOk();

        $saleMed = $this->postJson('/api/medications', [
            'name' => 'Vitamina D 50.000UI',
            'unit' => 'caixa',
            'min_stock' => 3,
            'unit_price' => 45.00,
        ])->assertCreated();
        $saleMed->assertJsonPath('data.is_internal_use', false);
        $saleId = (string) $saleMed->json('data.id');

        $internalMat = $this->postJson('/api/medications', [
            'name' => 'Luva Procedimento Nitrílica M',
            'unit' => 'caixa',
            'min_stock' => 5,
            'unit_price' => 30.00,
            'is_internal_use' => true,
        ])->assertCreated();
        // Price is ALWAYS disabled (0.0) for internal-use items even if sent in payload
        $internalMat
            ->assertJsonPath('data.is_internal_use', true)
            ->assertJsonPath('data.unit_price', 0);
        $internalId = (string) $internalMat->json('data.id');

        // 2. Filtering GET /api/medications by is_internal_use
        $this->getJson('/api/medications?is_internal_use=false')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $saleId);

        $this->getJson('/api/medications?is_internal_use=true')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $internalId);

        $this->getJson('/api/medications')
            ->assertOk()
            ->assertJsonCount(2, 'data');

        // 3. Register movements: they must inherit is_internal_use from the item
        $saleEntry = $this->postJson('/api/medications/movements', [
            'medication_id' => $saleId,
            'type' => 'entrada',
            'quantity' => 10,
            'unit_price' => 45.00,
        ])->assertCreated();
        $saleEntry->assertJsonPath('data.is_internal_use', false);

        $internalEntry = $this->postJson('/api/medications/movements', [
            'medication_id' => $internalId,
            'type' => 'entrada',
            'quantity' => 8,
            'unit_price' => 30.00,
        ])->assertCreated();
        $internalEntry
            ->assertJsonPath('data.is_internal_use', true)
            ->assertJsonPath('data.unit_price', 0)
            ->assertJsonPath('data.total_price', 0);

        $internalExit = $this->postJson('/api/medications/movements', [
            'medication_id' => $internalId,
            'type' => 'saida',
            'quantity' => 2,
            'reason' => 'Uso em sala de procedimentos',
        ])->assertCreated();
        $internalExit
            ->assertJsonPath('data.is_internal_use', true)
            ->assertJsonPath('data.unit_price', 0)
            ->assertJsonPath('data.total_price', 0);

        // 4. Changing item's is_internal_use later preserves historical movement snapshots
        $this->putJson("/api/medications/{$internalId}", [
            'is_internal_use' => false,
            'unit_price' => 30.00,
        ])->assertOk()->assertJsonPath('data.is_internal_use', false);

        $this->assertTrue(MedicationMovement::findOrFail($internalExit->json('data.id'))->is_internal_use);

        // Restore internal flag for summary test (also forces unit_price back to 0)
        $this->putJson("/api/medications/{$internalId}", [
            'is_internal_use' => true,
        ])->assertOk()->assertJsonPath('data.unit_price', 0);

        // 5. Filtering movements by is_internal_use
        $this->getJson('/api/medications/movements?is_internal_use=true')
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $this->getJson('/api/medications/movements?is_internal_use=false')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.medication_id', $saleId);

        // 6. Summary separates sale_stock_value (10 * 45 = 450) vs internal_use_stock_value (0 since internal items have no price)
        $this->getJson('/api/medications/summary')
            ->assertOk()
            ->assertJsonPath('data.total_medications', 2)
            ->assertJsonPath('data.sale_items_count', 1)
            ->assertJsonPath('data.internal_use_items_count', 1)
            ->assertJsonPath('data.total_stock_value', 450)
            ->assertJsonPath('data.sale_stock_value', 450)
            ->assertJsonPath('data.internal_use_stock_value', 0);

        // Summary filtered by is_internal_use=true
        $this->getJson('/api/medications/summary?is_internal_use=true')
            ->assertOk()
            ->assertJsonPath('data.total_medications', 1)
            ->assertJsonPath('data.total_stock_value', 0)
            ->assertJsonPath('data.internal_use_stock_value', 0)
            ->assertJsonPath('data.sale_stock_value', 0);

        // 7. Cash / Finance isolation: internal-use movements NEVER create financial transactions or affect cash closing
        $this->assertSame(0, FinancialTransaction::count());

        $today = now(config('app.timezone'))->toDateString();
        $this->postJson('/api/finance/cash-closings', [
            'closing_date' => $today,
            'declared_cash' => 0,
            'declared_card' => 0,
        ])
            ->assertCreated()
            ->assertJsonPath('data.system_total_cash', 0)
            ->assertJsonPath('data.system_total_card', 0)
            ->assertJsonPath('data.cash_difference', 0)
            ->assertJsonPath('data.card_difference', 0);
    }

    public function test_sale_medication_exit_creates_financial_transaction_and_enters_cash_closing(): void
    {
        $admin = $this->createUserWithRole('admin', ['name' => 'Gerente Admin']);
        $patient = Patient::create([
            'full_name' => 'Maria Paciente',
            'cpf' => '222.333.444-55',
        ]);

        Sanctum::actingAs($admin);

        // Create sale medication + internal-use material
        $saleMed = $this->postJson('/api/medications', [
            'name' => 'Tirzepatida 5mg',
            'unit' => 'ampola',
            'min_stock' => 2,
            'unit_price' => 150.00,
            'is_internal_use' => false,
        ])->assertCreated();
        $saleId = (string) $saleMed->json('data.id');

        $internalMat = $this->postJson('/api/medications', [
            'name' => 'Seringa 5mL',
            'unit' => 'seringa',
            'min_stock' => 5,
            'is_internal_use' => true,
        ])->assertCreated();
        $internalId = (string) $internalMat->json('data.id');

        // Stock entries (do NOT create financial transactions)
        $this->postJson('/api/medications/movements', [
            'medication_id' => $saleId,
            'type' => 'entrada',
            'quantity' => 10,
            'unit_price' => 150.00,
        ])->assertCreated();
        $this->postJson('/api/medications/movements', [
            'medication_id' => $internalId,
            'type' => 'entrada',
            'quantity' => 10,
        ])->assertCreated();
        $this->assertSame(0, FinancialTransaction::count());

        $today = now(config('app.timezone'))->toDateString();

        // 1. Sale exit in Dinheiro (linked to patient): 2 * 150 = 300
        $cashSale = $this->postJson('/api/medications/movements', [
            'medication_id' => $saleId,
            'type' => 'saida',
            'quantity' => 2,
            'payment_method' => 'Dinheiro',
            'patient_id' => $patient->id,
            'movement_at' => "{$today} 10:15:00",
            'reason' => 'Aplicação em consultório',
        ])->assertCreated();
        $cashSale
            ->assertJsonPath('data.payment_method', 'Dinheiro')
            ->assertJsonPath('data.total_price', 300);
        $this->assertNotNull($cashSale->json('data.financial_transaction_id'));

        // 2. Sale exit in Cartão (walk-in / no patient): 1 * 150 = 150
        $cardSale = $this->postJson('/api/medications/movements', [
            'medication_id' => $saleId,
            'type' => 'saida',
            'quantity' => 1,
            'payment_method' => 'Cartão',
            'movement_at' => "{$today} 11:00:00",
        ])->assertCreated();
        $cardSale
            ->assertJsonPath('data.payment_method', 'Cartão')
            ->assertJsonPath('data.total_price', 150);

        // 3. Both appear in GET /api/finance/transactions
        $txList = $this->getJson("/api/finance/transactions?date={$today}")
            ->assertOk()
            ->assertJsonCount(2, 'data');

        $names = collect($txList->json('data'))->pluck('patient_name')->all();
        $this->assertContains('Maria Paciente', $names);
        $this->assertContains('Não informado', $names);

        $procedures = collect($txList->json('data'))->pluck('procedure_name')->all();
        $this->assertContains('Tirzepatida 5mg (2 ampola)', $procedures);
        $this->assertContains('Tirzepatida 5mg (1 ampola)', $procedures);

        $recorders = collect($txList->json('data'))->pluck('recorded_by_name')->all();
        $this->assertContains('Gerente Admin', $recorders);

        // 4. Cash closing sums both sales accurately (300 cash, 150 card, 450 Clínico)
        $closing = $this->postJson('/api/finance/cash-closings', [
            'closing_date' => $today,
            'declared_cash' => 300,
            'declared_card' => 150,
        ])
            ->assertCreated()
            ->assertJsonPath('data.system_total_cash', 300)
            ->assertJsonPath('data.system_total_card', 150)
            ->assertJsonPath('data.total_clinico', 450)
            ->assertJsonPath('data.cash_difference', 0)
            ->assertJsonPath('data.card_difference', 0);

        // Cash closing report includes medication sales
        $this->getJson('/api/finance/cash-closings/'.$closing->json('data.id').'/report')
            ->assertOk()
            ->assertJsonPath('data.summary.system_total', 450)
            ->assertJsonCount(2, 'data.transactions');

        // 5. After cash is closed, another SALE exit for that date is blocked (422),
        //    while an INTERNAL-USE exit for that same date is still allowed (201)
        $this->postJson('/api/medications/movements', [
            'medication_id' => $saleId,
            'type' => 'saida',
            'quantity' => 1,
            'payment_method' => 'Dinheiro',
            'movement_at' => "{$today} 18:30:00",
        ])->assertUnprocessable()
            ->assertJsonPath('errors.movement_at.0', 'Caixa já fechado para esta data.');

        $this->postJson('/api/medications/movements', [
            'medication_id' => $internalId,
            'type' => 'saida',
            'quantity' => 1,
            'movement_at' => "{$today} 18:35:00",
        ])->assertCreated();

        $this->assertSame(2, FinancialTransaction::count());
    }
}
