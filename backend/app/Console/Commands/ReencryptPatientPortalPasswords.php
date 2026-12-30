<?php

namespace App\Console\Commands;

use App\Models\Patient;
use Illuminate\Console\Command;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Support\Facades\Crypt;

class ReencryptPatientPortalPasswords extends Command
{
    protected $signature = 'security:reencrypt-portal-passwords';

    protected $description = 'Re-encrypts patients.portal_password_encrypted using the current APP_KEY (utilizing APP_PREVIOUS_KEYS for decryption during rotation).';

    public function handle(): int
    {
        $reencrypted = 0;
        $failed = 0;

        Patient::query()
            ->whereNotNull('portal_password_encrypted')
            ->where('portal_password_encrypted', '!=', '')
            ->chunkById(100, function ($patients) use (&$reencrypted, &$failed): void {
                foreach ($patients as $patient) {
                    try {
                        $plain = Crypt::decryptString((string) $patient->portal_password_encrypted);
                        $patient->forceFill([
                            'portal_password_encrypted' => Crypt::encryptString($plain),
                        ])->saveQuietly();
                        $reencrypted++;
                    } catch (DecryptException) {
                        $failed++;
                        $this->warn("Não foi possível descriptografar portal_password_encrypted do paciente ID {$patient->id} (verifique APP_PREVIOUS_KEYS).");
                    }
                }
            });

        $this->info("Recriptografia concluída: {$reencrypted} registro(s) atualizado(s), {$failed} falha(s).");

        return $failed > 0 ? self::FAILURE : self::SUCCESS;
    }
}
