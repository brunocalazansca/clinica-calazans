<?php

namespace App\Console\Commands;

use App\Models\SecurityAuditLog;
use Illuminate\Console\Command;

class InspectSecurityAuditLogs extends Command
{
    protected $signature = 'security:audit-logs
                            {--severity= : Filtrar por severidade (info, warning, critical)}
                            {--event= : Filtrar por event_type exato}
                            {--limit=25 : Quantidade máxima de registros recentes}';

    protected $description = 'Inspeciona os eventos recentes de auditoria e alertas de segurança.';

    public function handle(): int
    {
        $limit = max(1, min(200, (int) $this->option('limit')));
        $query = SecurityAuditLog::query()
            ->with('user:id,name')
            ->orderByDesc('created_at')
            ->limit($limit);

        if ($severity = $this->option('severity')) {
            $query->where('severity', (string) $severity);
        }

        if ($event = $this->option('event')) {
            $query->where('event_type', (string) $event);
        }

        $logs = $query->get();

        if ($logs->isEmpty()) {
            $this->components->info('Nenhum evento de auditoria de segurança encontrado para os filtros informados.');

            return self::SUCCESS;
        }

        $rows = $logs->map(static fn (SecurityAuditLog $log): array => [
            $log->created_at?->format('Y-m-d H:i:s') ?? '-',
            strtoupper($log->severity),
            $log->event_type,
            $log->user_id !== null ? "{$log->user_id} ({$log->user?->name})" : '-',
            $log->ip_address ?? '-',
            $log->route ?? '-',
        ])->all();

        $this->table(['Data/Hora', 'Severidade', 'Evento', 'Usuário', 'IP', 'Rota'], $rows);

        return self::SUCCESS;
    }
}
