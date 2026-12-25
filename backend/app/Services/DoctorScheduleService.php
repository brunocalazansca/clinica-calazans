<?php

namespace App\Services;

use App\Models\DoctorSchedule;
use App\Models\User;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Repositories\Contracts\DoctorScheduleRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class DoctorScheduleService
{
    public function __construct(
        private readonly DoctorScheduleRepositoryInterface $schedules,
        private readonly DoctorRepositoryInterface $doctors,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, DoctorSchedule>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if ($user->hasRole('medico') && ! $user->isStaff()) {
            $doctor = $this->doctors->findByUserId($user->id);
            $filters['doctor_id'] = $doctor?->id ?? '00000000-0000-0000-0000-000000000000';
        } elseif ($user->hasRole('paciente') && ! $user->isStaff()) {
            $filters['active'] = true;
        }

        return $this->schedules->paginate($filters, $perPage);
    }

    public function find(string $id): DoctorSchedule
    {
        return $this->schedules->findOrFail($id)->load('doctor');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): DoctorSchedule
    {
        $this->validateScheduleWindow($data);

        return $this->schedules->create($data)->load('doctor');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): DoctorSchedule
    {
        $schedule = $this->schedules->findOrFail($id);
        $merged = array_merge($schedule->toArray(), $data);
        $this->validateScheduleWindow($merged);

        return $this->schedules->update($schedule, $data)->load('doctor');
    }

    public function delete(string $id): bool
    {
        $schedule = $this->schedules->findOrFail($id);

        return $this->schedules->delete($schedule);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function validateScheduleWindow(array $data): void
    {
        $hasSpecificDate = ! empty($data['specific_date']);
        $hasDayOfWeek = isset($data['day_of_week']) && $data['day_of_week'] !== '';

        if (! $hasSpecificDate && ! $hasDayOfWeek) {
            throw ValidationException::withMessages([
                'day_of_week' => ['Informe uma data específica ou um dia da semana recorrente.'],
            ]);
        }

        if (isset($data['start_time'], $data['end_time']) && $data['end_time'] <= $data['start_time']) {
            throw ValidationException::withMessages([
                'end_time' => ['O horário final deve ser posterior ao horário inicial.'],
            ]);
        }
    }
}
