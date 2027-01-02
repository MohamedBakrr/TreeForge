/** Display colours for common CSP values (R/G/B/Y colouring domains). */
export const VALUE_COLOURS: Record<string, string> = {
    R: '#ff7a6b',
    G: '#c4ff68',
    B: '#6ee7d8',
    Y: '#ffd166',
};

export function valueColour(value: string): string {
    return VALUE_COLOURS[value] ?? '#a78bfa';
}
