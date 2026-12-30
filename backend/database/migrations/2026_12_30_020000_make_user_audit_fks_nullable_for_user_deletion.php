<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tables/columns whose user foreign keys previously used `restrictOnDelete()`.
     * Converting them to nullable `nullOnDelete()` preserves all clinical and financial
     * audit history when an administrator deletes a user account.
     *
     * @var array<string, string>
     */
    private const COLUMNS = [
        'exam_results' => 'uploaded_by',
        'financial_transactions' => 'recorded_by',
        'cash_closings' => 'closed_by_user_id',
        'record_corrections' => 'requested_by',
        'medication_movements' => 'user_id',
    ];

    public function up(): void
    {
        $driver = DB::getDriverName();

        if ($driver === 'pgsql') {
            foreach (self::COLUMNS as $table => $column) {
                $fkName = "{$table}_{$column}_foreign";
                $idxName = "{$table}_{$column}_idx";

                DB::statement("ALTER TABLE \"{$table}\" DROP CONSTRAINT IF EXISTS \"{$fkName}\"");
                DB::statement("ALTER TABLE \"{$table}\" ALTER COLUMN \"{$column}\" DROP NOT NULL");
                DB::statement("ALTER TABLE \"{$table}\" ADD CONSTRAINT \"{$fkName}\" FOREIGN KEY (\"{$column}\") REFERENCES \"users\"(\"id\") ON DELETE SET NULL");
                DB::statement("CREATE INDEX IF NOT EXISTS \"{$idxName}\" ON \"{$table}\" (\"{$column}\")");
            }

            return;
        }

        foreach (self::COLUMNS as $table => $column) {
            Schema::table($table, function (Blueprint $blueprint) use ($column): void {
                $blueprint->dropForeign([$column]);
                $blueprint->unsignedBigInteger($column)->nullable()->change();
                $blueprint->foreign($column)->references('id')->on('users')->nullOnDelete();
            });
            DB::statement("CREATE INDEX IF NOT EXISTS \"{$table}_{$column}_idx\" ON \"{$table}\" (\"{$column}\")");
        }
    }

    public function down(): void
    {
        $driver = DB::getDriverName();

        if ($driver === 'pgsql') {
            foreach (self::COLUMNS as $table => $column) {
                $fkName = "{$table}_{$column}_foreign";
                $idxName = "{$table}_{$column}_idx";

                DB::statement("DROP INDEX IF EXISTS \"{$idxName}\"");
                DB::statement("ALTER TABLE \"{$table}\" DROP CONSTRAINT IF EXISTS \"{$fkName}\"");
                DB::statement("ALTER TABLE \"{$table}\" ADD CONSTRAINT \"{$fkName}\" FOREIGN KEY (\"{$column}\") REFERENCES \"users\"(\"id\") ON DELETE RESTRICT");
            }

            return;
        }

        foreach (self::COLUMNS as $table => $column) {
            Schema::table($table, function (Blueprint $blueprint) use ($column): void {
                $blueprint->dropForeign([$column]);
                $blueprint->foreign($column)->references('id')->on('users')->restrictOnDelete();
            });
        }
    }
};
