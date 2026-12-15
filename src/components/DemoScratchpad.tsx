import React, { useState } from 'react';

export function DemoScratchpad() {
  const [count, setCount] = useState(0);

  return (
    <div className="my-6 p-6 bg-[#151F30] border border-[#263449] rounded-2xl shadow-lg max-w-xl mx-auto text-white">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-bold text-[#10B981]">Temporary Demo Scratchpad</h3>
        <span className="px-2.5 py-1 text-xs font-semibold bg-emerald-500/20 text-emerald-400 rounded-full border border-emerald-500/30">
          Ready to Delete
        </span>
      </div>
      <p className="text-sm text-slate-300 mb-4">
        This is a temporary demo component created as a sandbox scratchpad. You can delete this file anytime when finished testing.
      </p>
      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={() => setCount((c) => c + 1)}
          className="px-4 py-2 bg-[#10B981] hover:bg-[#059669] text-white font-semibold rounded-xl text-sm transition-colors cursor-pointer"
        >
          Clicked {count} times
        </button>
        <button
          type="button"
          onClick={() => setCount(0)}
          className="px-4 py-2 bg-[#1C293B] hover:bg-[#263449] text-slate-300 hover:text-white font-medium rounded-xl text-sm transition-colors cursor-pointer border border-[#263449]"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
