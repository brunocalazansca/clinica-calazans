<?php

namespace Database\Seeders;

use App\Services\DefaultAdminService;
use Illuminate\Database\Seeder;

class AdminUserSeeder extends Seeder
{
    public function run(): void
    {
        app(DefaultAdminService::class)->ensure();
    }
}
