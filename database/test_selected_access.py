"""Regression tests for the selected policies using isolated fictional records."""
import pathlib
import re
import sqlite3
import unittest

SCHEMA = pathlib.Path(__file__).with_name('clinic-schema.sql').read_text()

class SelectedAccessTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.execute("attach database ':memory:' as public")
        self.db.execute("attach database ':memory:' as storage")
        self.user, self.role = 'patient-a', 'paciente'
        self.db.create_function('auth_uid', 0, lambda: self.user)
        self.db.create_function('is_staff', 0, lambda: self.role in ('admin', 'recepcao'))
        self.db.create_function('has_role', 2, lambda u, r: u == self.user and r == self.role)
        self.db.executescript('''
          create table public.doctors(id text, profile_id text, active boolean);
          insert into public.doctors values ('doctor-a','medic-a',true),('doctor-b','medic-b',false);
          create table public.doctor_schedules(id text,doctor_id text,active boolean);
          insert into public.doctor_schedules values ('slot-a','doctor-a',true),('slot-b','doctor-a',false),('slot-c','doctor-b',true);
          create table public.patients(id text,profile_id text);
          insert into public.patients values ('a','patient-a'),('b','patient-b');
          create table public.exam_results(file_path text,patient_id text,doctor_id text,status text);
          insert into public.exam_results values ('own.pdf','a','doctor-a','Disponível'),('pending.pdf','a','doctor-a','Em análise'),('other.pdf','b','doctor-b','Disponível');
          create table storage.objects(name text,bucket_id text);
          insert into storage.objects values ('own.pdf','exam-results'),('pending.pdf','exam-results'),('other.pdf','exam-results'),('orphan.pdf','exam-results'),('own.pdf','another-bucket');
        ''')

    def visible(self, policy, table, column):
        expression = re.search(r'create policy '+policy+r' .*? using\((.*)\);', SCHEMA)
        if expression is None:
            expression = re.search(r'create policy '+policy+r' .*? using \((.*)\);', SCHEMA)
        self.assertIsNotNone(expression)
        sql = expression.group(1).replace('auth.uid()', 'auth_uid()').replace('public.is_staff()', 'is_staff()').replace('public.has_role(', 'has_role(')
        return [r[0] for r in self.db.execute(f'select {column} from {table} where {sql} order by {column}')]

    def test_patients_only_see_active_booking_directory(self):
        self.assertEqual(self.visible('doctors_select','public.doctors','id'), ['doctor-a'])
        self.assertEqual(self.visible('doctor_schedules_select','public.doctor_schedules','id'), ['slot-a'])

    def test_medics_see_their_own_records_including_inactive_slots(self):
        self.user, self.role = 'medic-b','medico'
        self.assertEqual(self.visible('doctors_select','public.doctors','id'), ['doctor-b'])
        self.assertEqual(self.visible('doctor_schedules_select','public.doctor_schedules','id'), ['slot-c'])

    def test_staff_keep_full_directory_access(self):
        for role in ('admin','recepcao'):
            self.role = role
            self.assertEqual(len(self.visible('doctors_select','public.doctors','id')), 2)
            self.assertEqual(len(self.visible('doctor_schedules_select','public.doctor_schedules','id')), 3)

    def test_patient_cannot_download_other_pending_or_unlinked_files(self):
        self.assertEqual(self.visible('exam_file_read','storage.objects','name'), ['own.pdf'])
        self.user = 'patient-b'
        self.assertEqual(self.visible('exam_file_read','storage.objects','name'), ['other.pdf'])

    def test_medic_can_download_only_assigned_results(self):
        self.user, self.role = 'medic-a','medico'
        self.assertEqual(self.visible('exam_file_read','storage.objects','name'), ['own.pdf','pending.pdf'])

    def test_staff_access_stays_within_exam_bucket(self):
        self.role = 'admin'
        self.assertEqual(self.visible('exam_file_read','storage.objects','name'), ['orphan.pdf','other.pdf','own.pdf','pending.pdf'])

if __name__ == '__main__':
    unittest.main()
