export function element<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const match = root.querySelector<T>(selector);
  if (!match) throw new Error(`Elemento ausente: ${selector}`);
  return match;
}

export type Icon = (name: string, size?: number) => string;
export type Hero = (title: string, description: string, settings?: boolean) => string;
export type AudioButton = (id: string, label: string, symbol?: string, primary?: boolean) => string;
