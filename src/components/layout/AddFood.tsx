"use client";

import { useRef, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Icon, type IconName } from "@/components/ui/Icon";

export const ADD_FOOD_EVENT = "forage:add-food";

const METHODS: { id: string; label: string; hint: string; icon: IconName }[] = [
  { id: "search", label: "Search or scan", hint: "Find a food or scan its barcode", icon: "search" },
  { id: "camera", label: "Meal photo", hint: "Estimate from a picture", icon: "camera" },
  { id: "describe", label: "Describe it", hint: "Type what you ate", icon: "edit" },
  { id: "build", label: "Build a meal", hint: "Add several foods as one meal", icon: "meal" },
  { id: "manual", label: "Enter macros", hint: "Type the numbers yourself", icon: "calculator" },
];

// Plus button in the middle of the phone tab bar, and at the bottom of the
// food log on larger screens. `children` renders the tab bar around the button;
// the sheet stays outside it because the bar's styles apply to all its children.
export function AddFood({ children }: { children: (button: ReactNode) => ReactNode }) {
  const sheet = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const onLog = usePathname() === "/dashboard/calories";
  const open = () => sheet.current?.showModal();
  const close = () => sheet.current?.close();
  const choose = (method: string) => {
    close();
    // The open food log switches in place, which keeps the day being viewed
    if (onLog) window.dispatchEvent(new CustomEvent(ADD_FOOD_EVENT, { detail: method }));
    else router.push("/dashboard/calories?method=" + method);
  };
  return <>
    {children(<button className="dock-add" aria-label="Add food" aria-haspopup="dialog" onClick={open}><span><Plus size={26} /></span></button>)}
    <dialog ref={sheet} className="add-sheet" aria-label="Add food" onClick={(e) => { if (e.target === sheet.current) close(); }}>
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold">Add food</h2>
          <button aria-label="Close" className="p-2 -mr-2" onClick={close}><X size={20} /></button>
        </div>
        {METHODS.map((m) => (
          <button key={m.id} className="add-method" onClick={() => choose(m.id)}>
            <Icon name={m.icon} className="w-5 h-5 text-lime flex-shrink-0" />
            <span><b>{m.label}</b><small>{m.hint}</small></span>
          </button>
        ))}
      </div>
    </dialog>
    {onLog && <button className="log-add hidden lg:flex" aria-label="Add food" aria-haspopup="dialog" onClick={open}><Plus size={28} /></button>}
  </>;
}
