type ElementConstructor<T extends Element> = abstract new () => T;

export function queryAll<T extends Element>(selector: string, type: ElementConstructor<T>): T[] {
  const matches: T[] = [];

  for (const element of document.querySelectorAll(selector)) {
    if (element instanceof type) matches.push(element);
  }

  return matches;
}
