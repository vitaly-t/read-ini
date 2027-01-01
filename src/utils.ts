// Creates an own data property, safe for names like `__proto__`.
export function defineProp(target: object, name: string, value: any) {
    Object.defineProperty(target, name, {value, enumerable: true, writable: true, configurable: true});
}

export function parseSection(line: string): {name: string, alias?: string} | null {
    if (line[0] !== '[') {
        return null;
    }

    let quoted = false;
    let closing = -1;
    for (let i = 1; i < line.length; i++) {
        if (line[i] === '\\' && quoted) {
            i++;
        } else if (line[i] === '"') {
            quoted = !quoted;
        } else if (line[i] === ']' && !quoted) {
            closing = i;
            break;
        }
    }
    if (closing < 0) {
        return null;
    }

    const trailing = line.slice(closing + 1).trim();
    if (trailing && trailing[0] !== '#' && trailing[0] !== ';') {
        return null;
    }

    const body = line.slice(1, closing).trim();
    const match = body.match(/^([\w$.-]+)(?:\s+"([^"]*)")?\s*$/);
    if (!match) {
        return null;
    }

    return {name: match[1], alias: match[2]};
}
