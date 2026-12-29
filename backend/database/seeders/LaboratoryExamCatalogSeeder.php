<?php

namespace Database\Seeders;

use App\Models\ExamCatalog;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Database\Seeder;

class LaboratoryExamCatalogSeeder extends Seeder
{
    /**
     * Populates the `exam_catalog` table with all standard laboratory exams.
     *
     * Pricing rule:
     * - `price_cash` / `price_card`: higher value (applied when only 1 exam is selected).
     * - `price_cash_bundle` / `price_card_bundle`: lower value (applied when 2 or more exams are selected).
     */
    public function run(): void
    {
        // Format: [name, minPrice (2+ exams), maxPrice (1 exam)]
        $exams = [
            ['Hemograma', 15.00, 25.00],
            ['EAS', 15.00, 20.00],
            ['Beta HCG', 30.00, 30.00],
            ['Dengue NS1', 50.00, 50.00],
            ['Dengue IgM / IgG', 50.00, 50.00],
            ['TGO / TGP', 15.00, 20.00],
            ['Glicemia Jejum', 15.00, 30.00],
            ['Hemoglobina Glicada (Hb1Ac)', 25.00, 30.00],
            ['Creatinina / Ureia', 15.00, 15.00],
            ['TSH', 16.00, 20.00],
            ['T4 Livre', 16.00, 20.00],
            ['T3', 16.00, 20.00],
            ['Sódio / Potássio / Cloro / Magnésio / Ferro', 15.00, 20.00],
            ['Perfil Lipídico (LDL / HDL / VLDL / Trigli e Colesterol)', 25.00, 30.00],
            ['Gama GT / GGT', 20.00, 20.00],
            ['EPF (Fezes)', 15.00, 20.00],
            ['Urocultura', 45.00, 60.00],
            ['Tipagem Sanguínea', 25.00, 25.00],
            ['HIV', 45.00, 60.00],
            ['VDRL', 15.00, 20.00],
            ['Coombs Indireto', 70.00, 70.00],
            ['PCR (Proteína C Reativa)', 15.00, 25.00],
            ['PSA (Próstata)', 45.00, 45.00],
            ['Sorologia Hepatite B (HBsAg)', 25.00, 30.00],
            ['Sorologia Hepatite B (HBc IgG/IgM)', 35.00, 45.00],
            ['Sorologia Hepatite C (HCV)', 25.00, 35.00],
            ['Coagulograma Completo / TAP', 35.00, 40.00],
            ['LDH / DHL / Desidrogenase Láctica', 20.00, 20.00],
            ['Fator Rh', 20.00, 20.00],
            ['Ferro', 15.00, 15.00],
            ['Ferritina', 20.00, 20.00],
            ['Bilirrubinas Total e Frações', 20.00, 20.00],
            ['Ácido Úrico', 15.00, 15.00],
            ['Transferrina', 15.00, 15.00],
            ['Na, K, Ca, Mg, P', 15.00, 15.00],
            ['Insulina', 15.00, 15.00],
            ['Vitamina D', 25.00, 30.00],
            ['Proteína C Reativa Ultrassensível', 30.00, 30.00],
            ['ASLO', 20.00, 25.00],
            ['VHS', 20.00, 20.00],
            ['Vitamina B12', 25.00, 25.00],
            ['Ácido Fólico / Úrico', 25.00, 25.00],
            ['Homocisteína', 40.00, 40.00],
            ['D-Dímero', 85.00, 85.00],
            ['Testosterona', 35.00, 45.00],
            ['Glúten', 25.00, 25.00],
            ['Lactose', 60.00, 60.00],
        ];

        foreach ($exams as [$name, $minPrice, $maxPrice]) {
            $bundlePrice = $minPrice < $maxPrice ? $minPrice : null;

            ExamCatalog::updateOrCreate(
                [
                    'name' => $name,
                    'financial_category' => 'Laboratorial',
                ],
                [
                    'price_cash' => $maxPrice,
                    'price_cash_bundle' => $bundlePrice,
                    'price_card' => $maxPrice,
                    'price_card_bundle' => $bundlePrice,
                    'active' => true,
                ],
            );
        }

        CacheKeys::forgetExamCatalog();
        app(DomainCache::class)->bump(DomainCache::DOMAIN_FINANCE);
    }
}
