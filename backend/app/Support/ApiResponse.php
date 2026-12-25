<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;

final class ApiResponse
{
    /**
     * Standardized success JSON response.
     *
     * @param  array<string, mixed>  $meta
     */
    public static function success(
        mixed $data = null,
        string $message = 'OK',
        int $status = Response::HTTP_OK,
        array $meta = [],
    ): JsonResponse {
        $payload = [
            'success' => true,
            'message' => $message,
            'data' => $data,
        ];

        if ($meta !== []) {
            $payload['meta'] = $meta;
        }

        return response()->json($payload, $status);
    }

    /**
     * Standardized 201 Created JSON response.
     */
    public static function created(
        mixed $data = null,
        string $message = 'Registro criado com sucesso.',
    ): JsonResponse {
        return self::success($data, $message, Response::HTTP_CREATED);
    }

    /**
     * Standardized 204 No Content response.
     */
    public static function noContent(): Response
    {
        return response()->noContent();
    }

    /**
     * Standardized error JSON response.
     *
     * @param  array<string, mixed>|null  $errors
     */
    public static function error(
        string $message,
        int $status = Response::HTTP_BAD_REQUEST,
        ?array $errors = null,
        ?string $code = null,
    ): JsonResponse {
        $payload = [
            'success' => false,
            'message' => $message,
        ];

        if ($code !== null) {
            $payload['code'] = $code;
        }

        if ($errors !== null) {
            $payload['errors'] = $errors;
        }

        return response()->json($payload, $status);
    }

    /**
     * Standardized 422 Validation Error response.
     *
     * @param  array<string, array<int, string>>  $errors
     */
    public static function validationError(
        array $errors,
        string $message = 'Os dados informados são inválidos.',
    ): JsonResponse {
        return self::error(
            message: $message,
            status: Response::HTTP_UNPROCESSABLE_ENTITY,
            errors: $errors,
            code: 'VALIDATION_ERROR',
        );
    }

    /**
     * Standardized 401 Unauthenticated response.
     */
    public static function unauthorized(
        string $message = 'Sua sessão expirou ou não está autenticada.',
    ): JsonResponse {
        return self::error(
            message: $message,
            status: Response::HTTP_UNAUTHORIZED,
            code: 'UNAUTHENTICATED',
        );
    }

    /**
     * Standardized 403 Forbidden response.
     */
    public static function forbidden(
        string $message = 'Você não tem permissão para executar esta ação.',
    ): JsonResponse {
        return self::error(
            message: $message,
            status: Response::HTTP_FORBIDDEN,
            code: 'FORBIDDEN',
        );
    }

    /**
     * Standardized 404 Not Found response.
     */
    public static function notFound(
        string $message = 'Recurso não encontrado.',
    ): JsonResponse {
        return self::error(
            message: $message,
            status: Response::HTTP_NOT_FOUND,
            code: 'NOT_FOUND',
        );
    }
}
