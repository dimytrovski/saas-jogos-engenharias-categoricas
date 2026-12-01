import type { PlatformName } from "@/data/heroBackgrounds";

interface InitialPlatformItem {
  id: PlatformName;
  label: string;
  badgeClass: string;
  summary: string;
}

export const INITIAL_PLATFORM_CONTROLS: InitialPlatformItem[] = [
  {
    id: "Xbox",
    label: "Xbox",
    badgeClass: "bg-emerald-600 text-white border-emerald-500",
    summary: "Controle físico de Xbox girando na entrada do microSaaS.",
  },
  {
    id: "PlayStation",
    label: "PlayStation",
    badgeClass: "bg-blue-700 text-white border-blue-600",
    summary: "Controle físico de PlayStation girando na entrada do microSaaS.",
  },
  {
    id: "Nintendo",
    label: "Nintendo",
    badgeClass: "bg-rose-600 text-white border-rose-500",
    summary: "Controle físico de Nintendo girando na entrada do microSaaS.",
  },
  {
    id: "Windows",
    label: "Windows",
    badgeClass: "bg-sky-700 text-white border-sky-600",
    summary: "Controle físico de computador Windows girando na entrada do microSaaS.",
  },
  {
    id: "Mac",
    label: "MacOS",
    badgeClass: "bg-indigo-700 text-white border-indigo-600",
    summary: "Controle físico de MacOS girando na entrada do microSaaS.",
  },
];



