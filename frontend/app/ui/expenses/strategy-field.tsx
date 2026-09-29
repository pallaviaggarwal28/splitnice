'use client';

import { SplitStrategy } from '@/app/lib/definitions';
import ErrorMessage from '@/app/ui/common/error-message';

interface StrategyFieldProps {
  value: SplitStrategy;
  onChange: (strategy: SplitStrategy) => void;
  error?: string[];
}

export default function StrategyField({ value, onChange, error }: StrategyFieldProps) {
  return (
    <fieldset className="mb-4">
      <legend className="mb-2 block text-sm font-medium">How should this expense be split?</legend>
      <div className="rounded-md border border-gray-200 bg-white px-[14px] py-3 outline-2 outline-gray-200">
        <div className="flex gap-4">
          {Object.values(SplitStrategy).map((splitStrategy) => (
            <div key={splitStrategy} className="flex items-center">
              <input
                id={splitStrategy}
                name="strategy"
                type="radio"
                value={splitStrategy}
                checked={value === splitStrategy}
                onChange={() => onChange(splitStrategy)}
                className="h-4 w-4 cursor-pointer border-gray-300 bg-gray-100 text-gray-600 focus:ring-2"
                aria-describedby="strategy-error"
              />
              <label
                htmlFor={splitStrategy}
                className="ml-2 flex cursor-pointer items-center gap-1.5 rounded-full bg-gray-100 px-3 py-1.5 text-xs font-medium text-gray-600"
              >
                {splitStrategy}
              </label>
            </div>
          ))}
        </div>
      </div>
      {error ? <ErrorMessage field="strategy-error" error={error} /> : null}
    </fieldset>
  );
}
