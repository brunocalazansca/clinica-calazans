<?php

use App\Http\Controllers\Api\AppointmentController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CashClosingController;
use App\Http\Controllers\Api\ClinicDashboardController;
use App\Http\Controllers\Api\ClinicalDocumentController;
use App\Http\Controllers\Api\ClinicalProtocolController;
use App\Http\Controllers\Api\ClinicalVisitController;
use App\Http\Controllers\Api\DayOffController;
use App\Http\Controllers\Api\DoctorController;
use App\Http\Controllers\Api\DoctorScheduleController;
use App\Http\Controllers\Api\DocumentReviewController;
use App\Http\Controllers\Api\EmployeeController;
use App\Http\Controllers\Api\ExamCatalogController;
use App\Http\Controllers\Api\ExamResultController;
use App\Http\Controllers\Api\FinancialTransactionController;
use App\Http\Controllers\Api\MedicationController;
use App\Http\Controllers\Api\PatientController;
use App\Http\Controllers\Api\QueueController;
use App\Http\Controllers\Api\RecordCorrectionController;
use App\Http\Controllers\Api\SalaryAdvanceController;
use App\Http\Controllers\Api\TimeTrackingController;
use App\Http\Controllers\Api\UserManagementController;
use App\Http\Resources\UserResource;
use App\Support\ApiResponse;
use App\Support\CacheKeys;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Route;

Route::get('/health', function () {
    app(\App\Services\DefaultAdminService::class)->ensureIfMissing();

    return ApiResponse::success([
        'service' => config('app.name'),
        'status' => 'operational',
        'timestamp' => now()->toIso8601String(),
    ], 'API operacional.');
});

/*
|--------------------------------------------------------------------------
| Autenticação (/api/auth)
|--------------------------------------------------------------------------
*/
Route::prefix('auth')->group(function (): void {
    Route::post('/register', [AuthController::class, 'register']);
    Route::post('/login', [AuthController::class, 'login']);
    Route::post('/forgot-password', [AuthController::class, 'forgotPassword']);
    Route::post('/reset-password', [AuthController::class, 'resetPassword']);
    Route::post('/complete-registration', [AuthController::class, 'completeRegistration']);
    Route::get('/google', [AuthController::class, 'googleRedirect']);
    Route::get('/google/callback', [AuthController::class, 'googleCallback']);

    Route::middleware('auth:sanctum')->group(function (): void {
        Route::get('/me', [AuthController::class, 'me']);
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::post('/pin/setup', [AuthController::class, 'setupPin']);
        Route::post('/pin/verify', [AuthController::class, 'verifyPin']);
    });
});

/*
|--------------------------------------------------------------------------
| Rotas Protegidas por Sanctum + Perfis (admin, recepcao, medico, paciente)
|--------------------------------------------------------------------------
*/
Route::middleware('auth:sanctum')->group(function (): void {
    Route::get('/user', function (Request $request) {
        $user = $request->user();
        $payload = Cache::remember(
            CacheKeys::authUser($user->id),
            CacheKeys::TTL_AUTH_USER,
            fn (): array => (new UserResource($user->load(['roles.permissions', 'permissions'])))->resolve($request),
        );

        return ApiResponse::success($payload);
    });

    // Dashboard (/api/dashboard)
    Route::prefix('dashboard')
        ->middleware('role:admin|recepcao')
        ->group(function (): void {
            Route::get('/metrics', [ClinicDashboardController::class, 'metrics']);
        });

    // Pacientes (/api/patients)
    Route::prefix('patients')->group(function (): void {
        Route::get('/', [PatientController::class, 'index'])
            ->middleware('role:admin|recepcao|medico|paciente');
        Route::get('/{patient}', [PatientController::class, 'show'])
            ->middleware('role:admin|recepcao|medico');
        Route::get('/{patient}/clinical-history', [ClinicalVisitController::class, 'patientHistory'])
            ->middleware('role:admin|recepcao|medico');
        Route::post('/', [PatientController::class, 'store'])
            ->middleware('role:admin|recepcao');
        Route::put('/{patient}', [PatientController::class, 'update'])
            ->middleware('role:admin|recepcao');
        Route::post('/{patient}/reset-portal-password', [PatientController::class, 'resetPortalPassword'])
            ->middleware('role:admin|recepcao');
        Route::delete('/{patient}', [PatientController::class, 'destroy'])
            ->middleware('role:admin');
    });

    // Funcionários (/api/employees) — Gestão exclusiva de admin
    Route::prefix('employees')
        ->middleware('role:admin')
        ->group(function (): void {
            Route::get('/', [EmployeeController::class, 'index']);
            Route::get('/{employee}', [EmployeeController::class, 'show']);
            Route::post('/', [EmployeeController::class, 'store']);
            Route::put('/{employee}', [EmployeeController::class, 'update']);
            Route::delete('/{employee}', [EmployeeController::class, 'destroy']);
        });

    // Médicos, Agendas e Agendamentos (/api/schedules)
    Route::prefix('schedules')->group(function (): void {
        // Médicos (leitura por todos os perfis; escrita apenas admin)
        Route::get('/doctors', [DoctorController::class, 'index'])
            ->middleware('role:admin|recepcao|medico|paciente');
        Route::get('/doctors/{doctor}', [DoctorController::class, 'show'])
            ->middleware('role:admin|recepcao|medico');
        Route::post('/doctors', [DoctorController::class, 'store'])
            ->middleware('role:admin');
        Route::put('/doctors/{doctor}', [DoctorController::class, 'update'])
            ->middleware('role:admin');
        Route::delete('/doctors/{doctor}', [DoctorController::class, 'destroy'])
            ->middleware('role:admin');

        // Grade de horários dos médicos (leitura por todos os perfis; escrita apenas admin)
        Route::get('/doctor-schedules', [DoctorScheduleController::class, 'index'])
            ->middleware('role:admin|recepcao|medico|paciente');
        Route::get('/doctor-schedules/{schedule}', [DoctorScheduleController::class, 'show'])
            ->middleware('role:admin|recepcao|medico');
        Route::post('/doctor-schedules', [DoctorScheduleController::class, 'store'])
            ->middleware('role:admin');
        Route::put('/doctor-schedules/{schedule}', [DoctorScheduleController::class, 'update'])
            ->middleware('role:admin');
        Route::delete('/doctor-schedules/{schedule}', [DoctorScheduleController::class, 'destroy'])
            ->middleware('role:admin');

        // Consulta de horários livres + Agendamentos
        Route::get('/available-slots', [AppointmentController::class, 'availableSlots'])
            ->middleware('role:admin|recepcao|medico|paciente');
        Route::get('/appointments', [AppointmentController::class, 'index'])
            ->middleware('role:admin|recepcao|medico|paciente');
        Route::get('/appointments/{appointment}', [AppointmentController::class, 'show'])
            ->middleware('role:admin|recepcao|medico');
        Route::post('/appointments', [AppointmentController::class, 'store'])
            ->middleware('role:admin|recepcao|paciente');
        Route::put('/appointments/{appointment}', [AppointmentController::class, 'update'])
            ->middleware('role:admin|recepcao');
        Route::delete('/appointments/{appointment}', [AppointmentController::class, 'destroy'])
            ->middleware('role:admin|recepcao');
    });

    // Exames e Laudos (/api/exams)
    Route::prefix('exams')->group(function (): void {
        Route::get('/', [ExamResultController::class, 'index'])
            ->middleware('role:admin|recepcao|medico|paciente');
        Route::get('/{exam}', [ExamResultController::class, 'show'])
            ->middleware('role:admin|recepcao|medico|paciente');
        Route::get('/{exam}/open', [ExamResultController::class, 'open'])
            ->middleware('role:admin|recepcao|medico|paciente');
        Route::post('/', [ExamResultController::class, 'store'])
            ->middleware('role:admin|recepcao');
        Route::post('/{exam}/result', [ExamResultController::class, 'attachResult'])
            ->middleware('role:admin|recepcao|medico');
        Route::put('/{exam}', [ExamResultController::class, 'update'])
            ->middleware('role:admin|recepcao');
        Route::post('/{exam}', [ExamResultController::class, 'update'])
            ->middleware('role:admin|recepcao');
        Route::delete('/{exam}', [ExamResultController::class, 'destroy'])
            ->middleware('role:admin');
    });

    // Financeiro e Fechamento de Caixa (/api/finance)
    Route::prefix('finance')
        ->middleware('role:admin|recepcao')
        ->group(function (): void {
            // Catálogo de exames e preços (recepção somente leitura; escrita apenas admin)
            Route::get('/catalog', [ExamCatalogController::class, 'index']);
            Route::get('/catalog/{catalog}', [ExamCatalogController::class, 'show']);
            Route::post('/catalog', [ExamCatalogController::class, 'store'])
                ->middleware('role:admin');
            Route::put('/catalog/{catalog}', [ExamCatalogController::class, 'update'])
                ->middleware('role:admin');
            Route::delete('/catalog/{catalog}', [ExamCatalogController::class, 'destroy'])
                ->middleware('role:admin');

            // Entradas financeiras
            Route::get('/transactions', [FinancialTransactionController::class, 'index']);
            Route::get('/transactions/{transaction}', [FinancialTransactionController::class, 'show']);
            Route::post('/transactions', [FinancialTransactionController::class, 'store']);
            Route::delete('/transactions/{transaction}', [FinancialTransactionController::class, 'destroy'])
                ->middleware('role:admin');

            // Fechamento de caixa
            Route::get('/cash-closings', [CashClosingController::class, 'index']);
            Route::get('/cash-closings/{closing}', [CashClosingController::class, 'show']);
            Route::post('/cash-closings', [CashClosingController::class, 'store']);
            Route::get('/cash-closings/{closing}/report', [CashClosingController::class, 'report']);
        });

    // Ponto e Banco de Horas (/api/time-tracking)
    Route::prefix('time-tracking')
        ->middleware('role:admin|recepcao')
        ->group(function (): void {
            Route::get('/', [TimeTrackingController::class, 'index']);
            Route::post('/punch', [TimeTrackingController::class, 'punch']);
            Route::post('/adjust', [TimeTrackingController::class, 'adjust'])
                ->middleware('role:admin');
            Route::get('/balances', [TimeTrackingController::class, 'balances']);
        });

    // Escala de Folgas (/api/days-off)
    Route::prefix('days-off')
        ->middleware('role:admin|recepcao')
        ->group(function (): void {
            Route::get('/', [DayOffController::class, 'index']);
            Route::get('/calendar', [DayOffController::class, 'calendar']);
            Route::post('/', [DayOffController::class, 'store']);
            Route::patch('/{dayOff}/decide', [DayOffController::class, 'decide'])
                ->middleware('role:admin');
            Route::delete('/{dayOff}', [DayOffController::class, 'destroy'])
                ->middleware('role:admin');
        });

    // Vales e Adiantamentos (/api/salary-advances)
    Route::prefix('salary-advances')
        ->middleware('role:admin|recepcao')
        ->group(function (): void {
            Route::get('/', [SalaryAdvanceController::class, 'index']);
            Route::get('/summary', [SalaryAdvanceController::class, 'summary']);
            Route::post('/', [SalaryAdvanceController::class, 'store']);
            Route::patch('/{advance}/decide', [SalaryAdvanceController::class, 'decide'])
                ->middleware('role:admin');
            Route::delete('/{advance}', [SalaryAdvanceController::class, 'destroy'])
                ->middleware('role:admin');
        });

    // Gestão de Usuários e Perfis (/api/users) — exclusivo admin
    Route::prefix('users')
        ->middleware('role:admin')
        ->group(function (): void {
            Route::get('/', [UserManagementController::class, 'index']);
            Route::post('/role', [UserManagementController::class, 'storeRole']);
            Route::put('/{user}/role', [UserManagementController::class, 'updateRole']);
            Route::patch('/{user}/role', [UserManagementController::class, 'updateRole']);
            Route::patch('/{user}/status', [UserManagementController::class, 'updateStatus']);
            Route::post('/{user}/resend-activation', [UserManagementController::class, 'resendActivation']);
            Route::delete('/{user}/role', [UserManagementController::class, 'destroyRole']);
        });

    // Fila de Atendimento (/api/queue) — admin, recepção e médico
    Route::prefix('queue')
        ->middleware('role:admin|recepcao|medico')
        ->group(function (): void {
            Route::get('/', [QueueController::class, 'index']);
            Route::post('/', [QueueController::class, 'store']);
            Route::patch('/{entry}/status', [QueueController::class, 'updateStatus']);
            Route::post('/call-next', [QueueController::class, 'callNext']);
        });

    // Prontuários e Atendimentos (/api/visits)
    // Leitura/visualização: admin, recepção e médico (médico vê apenas os próprios)
    // Criação/edição/exclusão: exclusivo médico (admin e recepção apenas visualizam e imprimem)
    Route::prefix('visits')->group(function (): void {
        Route::middleware('role:admin|recepcao|medico')->group(function (): void {
            Route::get('/', [ClinicalVisitController::class, 'index']);
            Route::get('/{visit}', [ClinicalVisitController::class, 'show']);
        });

        Route::middleware('role:medico')->group(function (): void {
            Route::post('/', [ClinicalVisitController::class, 'store']);
            Route::put('/{visit}', [ClinicalVisitController::class, 'update']);
            Route::delete('/{visit}', [ClinicalVisitController::class, 'destroy']);
        });
    });

    // Protocolos Clínicos (/api/protocols) — exclusivo admin e médico
    Route::prefix('protocols')
        ->middleware('role:admin|medico')
        ->group(function (): void {
            Route::get('/', [ClinicalProtocolController::class, 'index']);
            Route::get('/{protocol}', [ClinicalProtocolController::class, 'show']);
            Route::post('/', [ClinicalProtocolController::class, 'store']);
            Route::put('/{protocol}', [ClinicalProtocolController::class, 'update']);
            Route::delete('/{protocol}', [ClinicalProtocolController::class, 'destroy']);
        });

    // Documentos Clínicos e Receituário (/api/clinical-documents)
    // Leitura/PDF: admin, médico e recepção (admin e recepção apenas visualizam/imprimem; médico vê apenas os próprios)
    // Escrita/exclusão: exclusivo médico
    Route::prefix('clinical-documents')->group(function (): void {
        Route::middleware('role:admin|medico|recepcao')->group(function (): void {
            Route::get('/', [ClinicalDocumentController::class, 'index']);
            Route::get('/{document}', [ClinicalDocumentController::class, 'show']);
            Route::get('/{document}/pdf-payload', [ClinicalDocumentController::class, 'pdfPayload']);
        });

        Route::middleware('role:medico')->group(function (): void {
            Route::post('/', [ClinicalDocumentController::class, 'store']);
            Route::put('/{document}', [ClinicalDocumentController::class, 'update']);
            Route::delete('/{document}', [ClinicalDocumentController::class, 'destroy']);
        });
    });

    // Controle de Medicamentos (/api/medications) — admin, recepção e médico (bloqueado para paciente)
    Route::prefix('medications')
        ->middleware('role:admin|recepcao|medico')
        ->group(function (): void {
            Route::get('/', [MedicationController::class, 'index']);
            Route::post('/', [MedicationController::class, 'store']);
            Route::get('/summary', [MedicationController::class, 'summary']);
            Route::get('/movements', [MedicationController::class, 'movements']);
            Route::post('/movements', [MedicationController::class, 'storeMovement']);
            Route::put('/{medication}', [MedicationController::class, 'update']);
            Route::delete('/{medication}', [MedicationController::class, 'destroy']);
        });

    // Revisões Clínicas (/api/reviews) — exclusivo admin e médico
    Route::prefix('reviews')
        ->middleware('role:admin|medico')
        ->group(function (): void {
            Route::get('/', [DocumentReviewController::class, 'index']);
            Route::post('/', [DocumentReviewController::class, 'store']);
            Route::patch('/{review}/decide', [DocumentReviewController::class, 'decide']);
        });

    // Correções Auditadas (/api/corrections) — exclusivo admin e médico
    Route::prefix('corrections')
        ->middleware('role:admin|medico')
        ->group(function (): void {
            Route::get('/', [RecordCorrectionController::class, 'index']);
            Route::post('/', [RecordCorrectionController::class, 'store']);
            Route::post('/{correction}/apply', [RecordCorrectionController::class, 'apply']);
        });
});
