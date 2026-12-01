type NonPlayStationPlatform = "Xbox" | "Nintendo" | "Windows" | "Mac";

interface RemainingPlatformConfig {
  id: NonPlayStationPlatform;
  displayName: string;
  assetPath: string;
  description: string;
  accentClass: string;
}

export const REMAINING_PLATFORMS: RemainingPlatformConfig[] = [
  {
    id: "Xbox",
    displayName: "Xbox",
    assetPath: "/controllers/xbox.png",
    description: "Controle Sem Fio Xbox Series Robot White girando.",
    accentClass: "border-emerald-500 bg-emerald-50 text-emerald-950",
  },
  {
    id: "Nintendo",
    displayName: "Nintendo",
    assetPath: "/controllers/nintendo.png",
    description: "Nintendo Switch Pro Controller girando.",
    accentClass: "border-rose-500 bg-rose-50 text-rose-950",
  },
  {
    id: "Windows",
    displayName: "Windows",
    assetPath: "/controllers/windows.png",
    description: "Computador Clássico Microsoft Windows girando.",
    accentClass: "border-sky-500 bg-sky-50 text-sky-950",
  },
  {
    id: "Mac",
    displayName: "MacOS",
    assetPath: "/controllers/mac.png",
    description: "Símbolo Oficial Apple MacOS girando.",
    accentClass: "border-indigo-500 bg-indigo-50 text-indigo-950",
  },
];



