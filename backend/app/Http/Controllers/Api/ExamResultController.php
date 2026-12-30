<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Exam\StoreExamResultRequest;
use App\Http\Requests\Exam\UpdateExamResultRequest;
use App\Http\Requests\Exam\UploadExamFileRequest;
use App\Http\Resources\ExamResultResource;
use App\Services\ExamResultService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExamResultController extends Controller
{
    public function __construct(
        private readonly ExamResultService $examResults,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_EXAMS, DomainCache::DOMAIN_PATIENTS, DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_FINANCE],
            'exams.index',
            DomainCache::requestScope($request, ['q', 'date', 'category', 'status', 'exclude_status', 'patient_id'], $request->user()),
            function () use ($request): array {
                $paginator = $this->examResults->list(
                    $request->user(),
                    $request->only(['q', 'date', 'category', 'status', 'exclude_status', 'patient_id']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => ExamResultResource::collection($paginator->items())->resolve($request),
                    'meta' => [
                        'current_page' => $paginator->currentPage(),
                        'per_page' => $paginator->perPage(),
                        'total' => $paginator->total(),
                        'last_page' => $paginator->lastPage(),
                    ],
                ];
            },
        );
    }

    public function show(Request $request, string $exam): JsonResponse
    {
        if ($request->boolean('include_portal_credentials') && $request->user()?->isStaff()) {
            $found = $this->examResults->findForUser($request->user(), $exam);
            $found->setAttribute('expose_portal_password', true);

            return ApiResponse::success(new ExamResultResource($found));
        }

        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_EXAMS, DomainCache::DOMAIN_PATIENTS, DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_FINANCE],
            'exams.show',
            [
                'id' => $exam,
                'rbac' => DomainCache::userScope($request->user()),
            ],
            fn (): array => [
                'data' => (new ExamResultResource($this->examResults->findForUser($request->user(), $exam)))->resolve($request),
            ],
        );
    }

    public function store(StoreExamResultRequest $request): JsonResponse
    {
        $created = $this->examResults->create(
            $request->user(),
            $request->safe()->except(['file']),
            $request->file('file'),
        );

        $message = $created->file_path
            ? 'Exame cadastrado com laudo anexado com sucesso.'
            : 'Solicitação de exame cadastrada com sucesso.';

        return ApiResponse::created(new ExamResultResource($created), $message);
    }

    public function attachResult(UploadExamFileRequest $request, string $exam): JsonResponse
    {
        $updated = $this->examResults->attachResult(
            $request->user(),
            $exam,
            $request->file('file'),
            $request->validated('notes'),
        );

        return ApiResponse::success(
            new ExamResultResource($updated),
            'Resultado anexado e liberado para o paciente com sucesso.',
        );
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
