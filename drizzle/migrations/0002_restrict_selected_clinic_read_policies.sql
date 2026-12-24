ALTER POLICY doctors_select ON public.doctors TO authenticated USING (
  (select public.is_staff())
  OR profile_id = (select auth.uid())
  OR (active AND (select public.has_role((select auth.uid()), 'paciente')))
);
ALTER POLICY doctor_schedules_select ON public.doctor_schedules TO authenticated USING (
  (select public.is_staff())
  OR doctor_id IN (select d.id from public.doctors d where d.profile_id = (select auth.uid()))
  OR (active AND (select public.has_role((select auth.uid()), 'paciente')) AND doctor_id IN (select d.id from public.doctors d where d.active))
);
ALTER POLICY exam_file_read ON storage.objects TO authenticated USING (
  bucket_id = 'exam-results'
  AND (
    (select public.is_staff())
    OR EXISTS (
      SELECT 1 FROM public.exam_results r
      WHERE r.file_path = storage.objects.name
      AND (
        (r.status <> 'Em análise' AND r.patient_id IN (
          SELECT p.id FROM public.patients p WHERE p.profile_id = (select auth.uid())
        ))
        OR r.doctor_id IN (
          SELECT d.id FROM public.doctors d WHERE d.profile_id = (select auth.uid())
        )
      )
    )
  )
);