<?php

namespace App\Observers;

use App\Models\Appointment;
use App\Models\CashClosing;
use App\Models\ClinicalDocument;
use App\Models\ClinicalProtocol;
use App\Models\ClinicalVisit;
use App\Models\Doctor;
use App\Models\DoctorSchedule;
use App\Models\DocumentReview;
use App\Models\Employee;
use App\Models\EmployeeDayOff;
use App\Models\ExamCatalog;
use App\Models\ExamResult;
use App\Models\FinancialTransaction;
use App\Models\Medication;
use App\Models\MedicationMovement;
use App\Models\Patient;
use App\Models\QueueEntry;
use App\Models\RecordCorrection;
use App\Models\SalaryAdvance;
use App\Models\TimeEntry;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Database\Eloquent\Model;

/**
 * Eloquent Observer that guarantees write-driven cache invalidation:
 * whenever any domain model is created, updated, or deleted, its owning domain
 * version (and dependent domains such as `dashboard`) is incremented immediately.
 */
final class DomainCacheObserver
{
    /**
     * @var array<class-string<Model>, string>
     */
    public const MODEL_DOMAINS = [
        Patient::class => DomainCache::DOMAIN_PATIENTS,
        Employee::class => DomainCache::DOMAIN_EMPLOYEES,
        Doctor::class => DomainCache::DOMAIN_DOCTORS,
        DoctorSchedule::class => DomainCache::DOMAIN_SCHEDULES,
        Appointment::class => DomainCache::DOMAIN_APPOINTMENTS,
        ExamResult::class => DomainCache::DOMAIN_EXAMS,
        ExamCatalog::class => DomainCache::DOMAIN_FINANCE,
        FinancialTransaction::class => DomainCache::DOMAIN_FINANCE,
        CashClosing::class => DomainCache::DOMAIN_CASH_CLOSINGS,
        TimeEntry::class => DomainCache::DOMAIN_TIME_TRACKING,
        EmployeeDayOff::class => DomainCache::DOMAIN_DAYS_OFF,
        SalaryAdvance::class => DomainCache::DOMAIN_SALARY_ADVANCES,
        QueueEntry::class => DomainCache::DOMAIN_QUEUE,
        ClinicalVisit::class => DomainCache::DOMAIN_VISITS,
        ClinicalProtocol::class => DomainCache::DOMAIN_PROTOCOLS,
        ClinicalDocument::class => DomainCache::DOMAIN_CLINICAL_DOCUMENTS,
        DocumentReview::class => DomainCache::DOMAIN_REVIEWS,
        RecordCorrection::class => DomainCache::DOMAIN_CORRECTIONS,
        Medication::class => DomainCache::DOMAIN_MEDICATIONS,
        MedicationMovement::class => DomainCache::DOMAIN_MEDICATIONS,
    ];

    public function __construct(
        private readonly DomainCache $cache,
    ) {}

    public function created(Model $model): void
    {
        $this->invalidate($model);
    }

    public function updated(Model $model): void
    {
        $this->invalidate($model);
    }

    public function deleted(Model $model): void
    {
        $this->invalidate($model);
    }

    private function invalidate(Model $model): void
    {
        $domain = self::MODEL_DOMAINS[$model::class] ?? null;

        if ($domain !== null) {
            $this->cache->bump($domain);
        }

        match ($model::class) {
            ExamCatalog::class => CacheKeys::forgetExamCatalog(),
            Doctor::class => CacheKeys::forgetDoctors(),
            DoctorSchedule::class => CacheKeys::forgetDoctorSchedules(),
            ClinicalProtocol::class => CacheKeys::forgetProtocols(),
            Medication::class, MedicationMovement::class => CacheKeys::forgetMedicationsSummary(),
            default => null,
        };
    }
}
