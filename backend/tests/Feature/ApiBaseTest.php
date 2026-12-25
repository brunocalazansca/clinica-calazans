<?php

namespace Tests\Feature;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

class ApiBaseTest extends TestCase
{
    public function test_health_endpoint_returns_standardized_json(): void
    {
        $response = $this->getJson('/api/health');

        $response
            ->assertOk()
            ->assertJson([
                'success' => true,
                'message' => 'API operacional.',
                'data' => [
                    'status' => 'operational',
                ],
            ]);
    }

    public function test_unauthenticated_api_request_returns_json_401(): void
    {
        $response = $this->get('/api/user');

        $response
            ->assertUnauthorized()
            ->assertJson([
                'success' => false,
                'code' => 'UNAUTHENTICATED',
            ]);
    }

    public function test_unknown_api_route_returns_json_404(): void
    {
        $response = $this->get('/api/rota-inexistente');

        $response
            ->assertNotFound()
            ->assertJson([
                'success' => false,
                'code' => 'NOT_FOUND',
            ]);
    }

    public function test_validation_exception_on_api_returns_standardized_json_422(): void
    {
        Route::post('/api/_test-validation', function (Request $request) {
            $request->validate([
                'email' => ['required', 'email'],
            ]);
        });

        $response = $this->post('/api/_test-validation', ['email' => 'invalido']);

        $response
            ->assertUnprocessable()
            ->assertJson([
                'success' => false,
                'code' => 'VALIDATION_ERROR',
            ])
            ->assertJsonStructure([
                'success',
                'message',
                'code',
                'errors' => ['email'],
            ]);
    }

    public function test_cors_allows_frontend_origin_and_required_headers(): void
    {
        $response = $this->withHeaders([
            'Origin' => 'http://localhost:5173',
            'Access-Control-Request-Method' => 'POST',
            'Access-Control-Request-Headers' => 'Authorization, Content-Type, Accept, X-Requested-With',
        ])->options('/api/health');

        $response->assertHeader('Access-Control-Allow-Origin', 'http://localhost:5173');
        $response->assertHeader('Access-Control-Allow-Credentials', 'true');
    }

    public function test_database_config_defaults_to_pgsql_and_defines_exam_results_s3_disk(): void
    {
        $databaseFile = file_get_contents(base_path('config/database.php'));

        $this->assertIsString($databaseFile);
        $this->assertStringContainsString("'default' => env('DB_CONNECTION', 'pgsql')", $databaseFile);
        $this->assertSame('s3', config('filesystems.disks.exam_results.driver'));
        $this->assertSame('private', config('filesystems.disks.exam_results.visibility'));
    }
}
