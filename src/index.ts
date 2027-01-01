import {readFileSync} from 'node:fs';

/**
 * Full section name, which consist of the section name itself, plus optional alias.
 *
 * In this implementation, when a section alias is specified, it is used for namespace
 * resolution instead of the section name.
 */
export type INI_Section = { name: string, alias?: string };

/**
 * Callback type for optional value converter used by `readIni` function.
 *
 * Note that `section` is `undefined` when it is global / root.
 * The converted value is not checked against the result type.
 */
export type INI_Key<T> = T extends object
    ? {[K in keyof T]: K | (T[K] extends object ? INI_Key<T[K]> : never)}[keyof T]
    : never;

export type INI_ConvertCB<T> = (cb: { key: INI_Key<T>, value: any, section?: INI_Section }) => unknown;

/**
 * Parses an `.ini` or `.env` content, with an optional value-type converter.
 *
 * - section `[name]` namespaces are supported:
 *   - When a section appears multiple times, its inner values are extended.
 *   - Sections called `global`/`root` (case-insensitive) expose root values.
 *   - Sections support aliasing: `[section "alias"]`, with the alias used as
 *     override for the section name.
 *   - Key-values inside malformed sections are ignored.
 * - each variable must be in the form of `name = value`
 * - spaces surrounding `=`, `value` or section names are ignored
 * - the `value` is taken until the end of line
 * - lines that start with `;` or `#` are skipped
 * - variables after an invalid section header are skipped until the next valid section
 */
export function readIni<T extends {}>(text: string, cb?: INI_ConvertCB<T>): T {
    const lines = text
        .replace(/\r/g, '')
        .split('\n')
        .map(a => a.trim())
        .filter(f => f.length > 0 && f[0] !== ';' && f[0] !== '#');

    const result: { [name: string]: any } = {};
    const sections = new WeakSet<object>();
    let root: any = result, section: INI_Section | undefined, invalidSection = false;
    for (const a of lines) {
        const m = a.match(/^\s*([\w$.-]+)\s*=\s*(.*)/);
        if (m) {
            if (!invalidSection) {
                const key = m[1] as INI_Key<T>, value = m[2];
                define(root, key as string, typeof cb === 'function' ? cb({key, value, section}) : value);
            }
        } else {
            const s = parseSection(a);
            if (s) {
                invalidSection = false;
                section = {name: s.name, alias: s.alias};
                const name = section.alias || section.name; // alias overrides name
                const name_lc = name.toLowerCase();
                if (name_lc === 'root' || name_lc === 'global') {
                    root = result;
                    section = undefined;
                } else {
                    const existing = Object.hasOwn(result, name) ? result[name] : undefined;
                    if (existing !== null && typeof existing === 'object' && sections.has(existing)) {
                        root = existing;
                    } else {
                        root = {};
                        sections.add(root);
                        define(result, name, root);
                    }
                }
            } else if (a[0] === '[') {
                invalidSection = true;
            }
        }
    }
    return result as T;
}

/**
 * Reads and parses an INI (or `./env`) file, with an optional value-type converter.
 *
 * Underneath, it just reads the file and passes the text into the `readIni` function.
 */
export function readIniFile<T extends {}>(iniFile: string, cb?: INI_ConvertCB<T>): T {
    const text = readFileSync(iniFile, 'utf-8');
    return readIni(text, cb);
}

// Creates an own data property, safe for names like `__proto__`.
function define(target: object, name: string, value: any) {
    Object.defineProperty(target, name, {value, enumerable: true, writable: true, configurable: true});
}

function parseSection(line: string): {name: string, alias?: string} | null {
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
