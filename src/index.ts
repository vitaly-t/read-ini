import {readFileSync} from 'node:fs';
import {defineProp, parseSection} from './utils';

/**
 * Full section name, which consist of the section name itself, plus optional alias.
 *
 * In this implementation, when a section alias is specified, it is used for namespace
 * resolution instead of the section name.
 */
export type INI_Section = { name: string, alias?: string };

type INI_SectionKeys<T> = T extends object ? keyof T : never;
type INI_StringKey<T> = T extends string | number ? `${T}` : never;

/** Keys at the root and inside sections, where parsed keys are always strings. */
export type INI_Key<T> = T extends object
    ? [keyof T] extends [never]
        ? string
        : INI_StringKey<{ [K in keyof T]-?: K | INI_SectionKeys<NonNullable<T[K]>> }[keyof T]>
    : never;

/**
 * Callback type for optional value converter used by `readIni` function.
 *
 * Note that `section` is `undefined` when it is global / root.
 * The converted value is not checked against the result type.
 */
export type INI_ConvertCB<T> = (cb: { key: INI_Key<T>, value: string, section?: INI_Section }) => unknown;

/**
 * Notification of malformed lines and key-value lines skipped inside malformed sections.
 *
 * It reports the original line text without its line ending, and the 1-based line number.
 * Blank lines and comments are not reported.
 */
export type ParseIssueCB = (text: string, line: number) => void;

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
 *
 * @param text - text to be parsed
 * @param [cb] - value-conversion callback
 * @param [issues] - callback to receive details of ignored malformed and key-value lines.
 */
export function readIni<T extends {}>(text: string, cb?: INI_ConvertCB<T>, issues?: ParseIssueCB): T {
    const lines = text.split('\n');

    const result: { [name: string]: any } = {};
    const sections = new WeakSet<object>();
    let root: any = result, section: INI_Section | undefined, invalidSection = false;
    for (let i = 0; i < lines.length; i++) {
        const line = i < lines.length - 1 && lines[i].endsWith('\r')
            ? lines[i].slice(0, -1) : lines[i];
        const a = line.replace(/\r/g, '').trim();
        if (!a || a[0] === ';' || a[0] === '#') {
            continue;
        }
        const m = a.match(/^\s*([\w$.-]+)\s*=\s*(.*)/);
        if (m) {
            if (!invalidSection) {
                const key = m[1] as INI_Key<T>, value = m[2];
                defineProp(root, key as string, typeof cb === 'function' ? cb({key, value, section}) : value);
            } else {
                issues?.(line, i + 1);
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
                        defineProp(result, name, root);
                    }
                }
            } else {
                if (a[0] === '[') {
                    invalidSection = true;
                }
                issues?.(line, i + 1);
            }
        }
    }
    return result as T;
}

/**
 * Reads and parses an INI (or `./env`) file, with an optional value-type converter.
 *
 * Underneath, it just reads the file and passes the text into the `readIni` function.
 *
 * @param iniFile - file to be read and parsed
 * @param [cb] - value-conversion callback
 * @param [issues] - callback to receive details of ignored malformed and key-value lines.
 */
export function readIniFile<T extends {}>(iniFile: string, cb?: INI_ConvertCB<T>, issues?: ParseIssueCB): T {
    const text = readFileSync(iniFile, 'utf-8');
    return readIni(text, cb, issues);
}
