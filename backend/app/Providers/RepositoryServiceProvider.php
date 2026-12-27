<?php

namespace App\Providers;

use App\Repositories\AppointmentRepository;
use App\Repositories\CashClosingRepository;
use App\Repositories\ClinicalDocumentRepository;
use App\Repositories\ClinicalProtocolRepository;
use App\Repositories\ClinicalVisitRepository;
use App\Repositories\Contracts\AppointmentRepositoryInterface;
use App\Repositories\Contracts\CashClosingRepositoryInterface;
use App\Repositories\Contracts\ClinicalDocumentRepositoryInterface;
use App\Repositories\Contracts\ClinicalProtocolRepositoryInterface;
use App\Repositories\Contracts\ClinicalVisitRepositoryInterface;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Repositories\Contracts\DoctorScheduleRepositoryInterface;
use App\Repositories\Contracts\DocumentReviewRepositoryInterface;
use App\Repositories\Contracts\EmployeeDayOffRepositoryInterface;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
use App\Repositories\Contracts\ExamCatalogRepositoryInterface;
use App\Repositories\Contracts\ExamResultRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use App\Repositories\Contracts\MedicationMovementRepositoryInterface;
use App\Repositories\Contracts\MedicationRepositoryInterface;
use App\Repositories\Contracts\PatientRepositoryInterface;
use App\Repositories\Contracts\QueueEntryRepositoryInterface;
use App\Repositories\Contracts\RecordCorrectionRepositoryInterface;
use App\Repositories\Contracts\SalaryAdvanceRepositoryInterface;
use App\Repositories\Contracts\TimeEntryRepositoryInterface;
use App\Repositories\DoctorRepository;
use App\Repositories\DoctorScheduleRepository;
use App\Repositories\DocumentReviewRepository;
use App\Repositories\EmployeeDayOffRepository;
use App\Repositories\EmployeeRepository;
use App\Repositories\ExamCatalogRepository;
use App\Repositories\ExamResultRepository;
use App\Repositories\FinancialTransactionRepository;
use App\Repositories\MedicationMovementRepository;
use App\Repositories\MedicationRepository;
use App\Repositories\PatientRepository;
use App\Repositories\QueueEntryRepository;
use App\Repositories\RecordCorrectionRepository;
use App\Repositories\SalaryAdvanceRepository;
use App\Repositories\TimeEntryRepository;
use Illuminate\Support\ServiceProvider;

class RepositoryServiceProvider extends ServiceProvider
{
    /**
     * @var array<class-string, class-string>
     */
    public array $bindings = [
        PatientRepositoryInterface::class => PatientRepository::class,
        EmployeeRepositoryInterface::class => EmployeeRepository::class,
        DoctorRepositoryInterface::class => DoctorRepository::class,
        DoctorScheduleRepositoryInterface::class => DoctorScheduleRepository::class,
        AppointmentRepositoryInterface::class => AppointmentRepository::class,
        ExamResultRepositoryInterface::class => ExamResultRepository::class,
        ExamCatalogRepositoryInterface::class => ExamCatalogRepository::class,
        FinancialTransactionRepositoryInterface::class => FinancialTransactionRepository::class,
        CashClosingRepositoryInterface::class => CashClosingRepository::class,
        TimeEntryRepositoryInterface::class => TimeEntryRepository::class,
        EmployeeDayOffRepositoryInterface::class => EmployeeDayOffRepository::class,
        SalaryAdvanceRepositoryInterface::class => SalaryAdvanceRepository::class,
        QueueEntryRepositoryInterface::class => QueueEntryRepository::class,
        ClinicalVisitRepositoryInterface::class => ClinicalVisitRepository::class,
        ClinicalProtocolRepositoryInterface::class => ClinicalProtocolRepository::class,
        ClinicalDocumentRepositoryInterface::class => ClinicalDocumentRepository::class,
        DocumentReviewRepositoryInterface::class => DocumentReviewRepository::class,
        RecordCorrectionRepositoryInterface::class => RecordCorrectionRepository::class,
        MedicationRepositoryInterface::class => MedicationRepository::class,
        MedicationMovementRepositoryInterface::class => MedicationMovementRepository::class,
    ];
}
