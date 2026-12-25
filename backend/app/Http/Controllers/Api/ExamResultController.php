<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Exam\StoreExamResultRequest;
use App\Http\Requests\Exam\UpdateExamResultRequest;
use App\Http\Resources\ExamResultResource;
use App\Services\ExamResultService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExamResultController extends Controller
{
    public function __construct(
        private readonly ExamResultService $examResults,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->examResults->list(
            $request->user(),
            $request->only(['q', 'date', 'category', 'status', 'patient_id']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            ExamResultResource::collection($paginator->items()),
            'OK',
            200,
            [
                'current_page' => $paginator->currentPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'last_page' => $paginator->lastPage(),
            ],
        );
    }

    public function show(Request $request, string $exam): JsonResponse
    {
        return ApiResponse::success(
            new ExamResultResource($this->examResults->findForUser($request->user(), $exam)),
        );
    }

    public function store(StoreExamResultRequest $request): JsonResponse
    {
        $created = $this->examResults->create(
            $request->user(),
            $request->safe()->except(['file']),
            $request->file('file'),
        );

        return ApiResponse::created(new ExamResultResource($created), 'Resultado de exame enviado com sucesso.');
    }

    public function update(UpdateExamResultRequest $request, string $exam): JsonResponse
    {
        $updated = $this->examResults->update(
            $exam,
            $request->safe()->except(['file']),
            $request->file('file'),
        );

        return ApiResponse::success(new ExamResultResource($updated), 'Resultado de exame atualizado com sucesso.');
    }

    public function destroy(string $exam): JsonResponse
    {
        $this->examResults->delete($exam);

        return ApiResponse::success(null, 'Resultado de exame excluído com sucesso.');
    }

    public function open(Request $request, string $exam): JsonResponse
    {
        $download = filter_var($request->query('download', false), FILTER_VALIDATE_BOOLEAN);
        $result = $this->examResults->openFile($request->user(), $exam, $download);

        return ApiResponse::success([
            'url' => $result['url'],
            'expires_in_seconds' => $result['expires_in_seconds'],
            'exam' => new ExamResultResource($result['exam']),
        ]);
    }
}
