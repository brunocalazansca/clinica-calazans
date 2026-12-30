<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\User;
use App\Repositories\Contracts\AppointmentRepositoryInterface;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Repositories\Contracts\DoctorScheduleRepositoryInterface;
use App\Repositories\Contracts\PatientRepositoryInterface;
use App\Support\DomainCache;
use Carbon\Carbon;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class AppointmentService
{
    public function __construct(
        private readonly AppointmentRepositoryInterface $appointments,
        private readonly DoctorScheduleRepositoryInterface $schedules,
        private readonly PatientRepositoryInterface $patients,
        private readonly DoctorRepositoryInterface $doctors,
        private readonly DomainCache $cache,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, Appointment>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->isStaff()) {
            if ($user->hasRole('medico')) {
                $doctor = $this->doctors->findByUserId($user->id);
                $filters['doctor_id'] = $doctor?->id ?? '00000000-0000-0000-0000-000000000000';
            } else {
                $patient = $this->patients->findByUserId($user->id);
                $filters['patient_id'] = $patient?->id ?? '00000000-0000-0000-0000-000000000000';
            }
        }

        return $this->appointments->paginate($filters, $perPage);
    }

    public function find(string $id): Appointment
    {
        return $this->appointments->findOrFail($id)->load(['patient', 'doctor']);
    }

    public function findForUser(User $user, string $id): Appointment
    {
        $appointment = $this->find($id);

        if (! $user->isStaff()) {
            if ($user->hasRole('medico')) {
                $ownDoctor = $this->doctors->findByUserId($user->id);
                if ($ownDoctor === null || $appointment->doctor_id !== $ownDoctor->id) {
                    throw new AuthorizationException('Você só pode visualizar os seus próprios agendamentos.');
                }
            } else {
                $ownPatient = $this->patients->findByUserId($user->id);
                if ($ownPatient === null || $appointment->patient_id !== $ownPatient->id) {
                    throw new AuthorizationException('Você só pode visualizar os seus próprios agendamentos.');
                }
            }
        }

        return $appointment;
    }

    /**
     * @return array<int, array{slot: string, service: string}>
     */
    public function availableSlots(string $doctorId, string $date): array
    {
        $target = Carbon::parse($date, config('app.timezone'))->startOfDay();
        $today = now(config('app.timezone'))->startOfDay();

        if ($target->lt($today)) {
            return [];
        }

        $dateStr = $target->toDateString();

        return $this->cache->remember(
            [DomainCache::DOMAIN_APPOINTMENTS, DomainCache::DOMAIN_SCHEDULES, DomainCache::DOMAIN_DOCTORS],
            'appointments.available_slots',
            [
                'doctor_id' => $doctorId,
                'date' => $dateStr,
            ],
            function () use ($doctorId, $target, $dateStr): array {
                $schedules = $this->schedules->getActiveForDoctorOnDate(
                    $doctorId,
                    $dateStr,
                    $target->dayOfWeek,
                );

                $bookedTimes = $this->appointments
                    ->getNonCancelledForDoctorOnDate($doctorId, $dateStr)
                    ->map(fn (Appointment $a): string => substr((string) $a->scheduled_time, 0, 5))
                    ->all();

                $slots = [];
                $seen = [];

                foreach ($schedules as $schedule) {
                    $startMinutes = $this->timeToMinutes($schedule->start_time);
                    $endMinutes = $this->timeToMinutes($schedule->end_time);
                    $step = max(5, (int) $schedule->slot_duration_minutes);

                    for ($m = $startMinutes; $m + $step <= $endMinutes; $m += $step) {
                        $slot = sprintf('%02d:%02d', intdiv($m, 60), $m % 60);
                        $key = $slot.'|'.$schedule->service_type;

                        if (in_array($slot, $bookedTimes, true) || isset($seen[$key])) {
                            continue;
                        }

                        $seen[$key] = true;
                        $slots[] = [
                            'slot' => $slot,
                            'service' => $schedule->service_type,
                        ];
                    }
                }

                usort($slots, fn (array $a, array $b): int => strcmp($a['slot'], $b['slot']));

                return $slots;
            },
        );
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(User $user, array $data): Appointment
    {
        $time = substr((string) $data['scheduled_time'], 0, 5);
        $data['scheduled_time'] = $time;

        if (! $user->isStaff()) {
            $patient = $this->patients->findByUserId($user->id);
            if (! $patient || $patient->id !== ($data['patient_id'] ?? null)) {
                throw new AuthorizationException('Você só pode solicitar agendamento para seu próprio cadastro.');
            }

            $available = $this->availableSlots((string) $data['doctor_id'], (string) $data['scheduled_date']);
            $matches = collect($available)->contains(
                fn (array $s): bool => $s['slot'] === $time && $s['service'] === ($data['exam_or_consult_type'] ?? 'Consulta'),
            );

            if (! $matches) {
                throw ValidationException::withMessages([
                    'scheduled_time' => ['Este horário não está disponível. Escolha outro horário.'],
                ]);
            }

            $data['status'] = 'Solicitado';
        }

        if ($this->appointments->slotExists((string) $data['doctor_id'], (string) $data['scheduled_date'], $time)) {
            throw ValidationException::withMessages([
                'scheduled_time' => ['Já existe um agendamento ativo para este médico nesse horário.'],
            ]);
        }

        return $this->appointments->create($data)->load(['patient', 'doctor']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(User $user, string $id, array $data): Appointment
    {
        if (! $user->isStaff()) {
            throw new AuthorizationException('Somente a equipe da clínica pode alterar agendamentos.');
        }

        $appointment = $this->appointments->findOrFail($id);
        $doctorId = (string) ($data['doctor_id'] ?? $appointment->doctor_id);
        $date = (string) ($data['scheduled_date'] ?? $appointment->scheduled_date->toDateString());
        $time = substr((string) ($data['scheduled_time'] ?? $appointment->scheduled_time), 0, 5);
        $status = (string) ($data['status'] ?? $appointment->status);

        if (isset($data['scheduled_time'])) {
            $data['scheduled_time'] = $time;
        }

        if ($status !== 'Cancelado' && $this->appointments->slotExists($doctorId, $date, $time, $appointment->id)) {
            throw ValidationException::withMessages([
                'scheduled_time' => ['Já existe um agendamento ativo para este médico nesse horário.'],
            ]);
        }

        return $this->appointments->update($appointment, $data)->load(['patient', 'doctor']);
    }

    public function delete(string $id): bool
    {
        $appointment = $this->appointments->findOrFail($id);

        return $this->appointments->delete($appointment);
    }

    private function timeToMinutes(string $time): int
    {
        [$h, $m] = array_pad(explode(':', $time), 2, '0');

        return ((int) $h * 60) + (int) $m;
    }
}
