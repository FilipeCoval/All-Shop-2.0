import React from 'react';
import { birthdayMaximum } from '../src/domain/customerBirthday';

export default function BirthdayField({ id, value, onChange }: {
  id: string; value: string; onChange: (value: string) => void;
}) {
  return <div>
    <label htmlFor={id} className="block text-sm font-bold text-gray-700 dark:text-slate-300 mb-2">Data de nascimento <span className="font-normal">(opcional)</span></label>
    <input id={id} name="birthday" type="date" autoComplete="bday" max={birthdayMaximum()}
      value={value} onChange={event => onChange(event.target.value)} aria-describedby={`${id}-help`}
      className="w-full min-w-0 p-3 bg-gray-50 dark:bg-slate-800 border border-gray-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-primary outline-none text-gray-900 dark:text-white" />
    <p id={`${id}-help`} className="text-sm text-gray-600 dark:text-slate-400 mt-2">Recebe automaticamente 100 AllPoints no teu aniversário, uma vez por ano, com esta data guardada. Não precisas de iniciar sessão nesse dia. Podes preenchê-la ou alterá-la em Meu Perfil.</p>
  </div>;
}
