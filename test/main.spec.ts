import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {INI_Key, readIni, readIniFile} from '../src';

describe('prototype pollution', () => {
    const toStringBefore = Object.prototype.toString;
    const check = () => {
        assert.strictEqual(Object.prototype.toString, toStringBefore);
        assert.deepStrictEqual(Object.keys(Object.prototype), []);
        assert.strictEqual(Object.getPrototypeOf({}), Object.prototype);
        assert.strictEqual(({} as any).polluted, undefined);
        assert.strictEqual((toStringBefore as any).call, Function.prototype.call);
    };
    it('must isolate [__proto__] section', () => {
        const seen: any[] = [];
        const r: any = readIni('top=1\n[a]\nx=1\n[__proto__]\npolluted=yes', ({value, section}) => {
            seen.push(section?.name);
            return value;
        });
        check();
        assert.strictEqual(r.top, '1');
        assert.deepStrictEqual(r.a, {x: '1'});
        assert.deepStrictEqual(seen, [undefined, 'a', '__proto__']);
        assert.deepStrictEqual(Object.getOwnPropertyDescriptor(r, '__proto__')?.value, {polluted: 'yes'});
        assert.strictEqual(Object.getPrototypeOf(r), Object.prototype);
    });
    it('must isolate aliased __proto__ section', () => {
        const r: any = readIni('[x "__proto__"]\npolluted=yes');
        check();
        assert.deepStrictEqual(Object.getOwnPropertyDescriptor(r, '__proto__')?.value, {polluted: 'yes'});
    });
    it('must not write into inherited members', () => {
        const r: any = readIni('[toString]\ncall=x\n[valueOf]\ncall=y');
        check();
        assert.deepStrictEqual(r.toString, {call: 'x'});
        assert.deepStrictEqual(r.valueOf, {call: 'y'});
    });
    it('must handle [constructor]', () => {
        const r: any = readIni('[constructor]\nprototype=x\npolluted=y');
        check();
        assert.deepStrictEqual(r.constructor, {prototype: 'x', polluted: 'y'});
        assert.strictEqual(Object.prototype.constructor, Object);
    });
    it('must handle a __proto__ key', () => {
        const r: any = readIni('__proto__=x\npolluted=y');
        check();
        assert.strictEqual(Object.getPrototypeOf(r), Object.prototype);
        assert.strictEqual(Object.getOwnPropertyDescriptor(r, '__proto__')?.value, 'x');
        assert.strictEqual(r.polluted, 'y');
    });
    it('must replace a scalar with a section of the same name', () => {
        const r: any = readIni('a=1\n[a]\nb=2');
        assert.deepStrictEqual(r.a, {b: '2'});
    });
});

const inputsFolder = './test/inputs';

describe('root sections', () => {
    it('must support [root] with case-insensitive names', () => {
        const result = readIni('before=1\n[RoOt]\nafter=2');
        assert.deepStrictEqual(result, {before: '1', after: '2'});
    });
    it('must support global and root aliases', () => {
        const result = readIni([
            '[section "GLOBAL"]',
            'first=1',
            '[section "ROOT"]',
            'second=2'
        ].join('\n'));
        assert.deepStrictEqual(result, {first: '1', second: '2'});
    });
    it('must switch back to sections after a root section', () => {
        const result = readIni('[a]\nx=1\n[root]\ny=2\n[z]\nw=3');
        assert.deepStrictEqual(result, {
            a: {x: '1'},
            y: '2',
            z: {w: '3'}
        });
    });
    it('must omit root section metadata in the converter', () => {
        const seen: any[] = [];
        const result = readIni('[ROOT]\nvalue=1\n[a]\nother=2', ({key, value, section}) => {
            seen.push({key, value, section});
            return value;
        });
        assert.deepStrictEqual(result, {value: '1', a: {other: '2'}});
        assert.strictEqual(seen[0].section, undefined);
        assert.deepStrictEqual(seen[1].section, {name: 'a', alias: undefined});
    });
});

describe('invalid sections', () => {
    const invalidHeaders = [
        '[section abc]',
        "[section 'abc']",
        '[section "abc]',
        '[section "abc" extra]',
        '[!section]',
        '[broken [root]]',
        '[section] trailing text',
        '[]',
        '[section',
        '['
    ];

    for (const header of invalidHeaders) {
        it(`must skip variables after ${header} until a valid section`, () => {
            const seen: string[] = [];
            const result = readIni([
                'top=1',
                '[previous]',
                'before=2',
                header,
                'ignored=3',
                'garbage',
                'x',
                'bad key=ignored',
                '# comment',
                '; comment',
                '',
                'also_ignored=4',
                '[previous]',
                'after=5',
                '[misc "root"]',
                'root_value=6'
            ].join('\n'), ({key, value}) => {
                seen.push(String(key));
                return value;
            });
            assert.deepStrictEqual(result, {
                top: '1',
                previous: {before: '2', after: '5'},
                root_value: '6'
            });
            assert.deepStrictEqual(seen, ['top', 'before', 'after', 'root_value']);
        });
    }

    it('must skip variables after an invalid section at the root until a valid section', () => {
        const result = readIni('before=1\n[section abc]\nignored=2\n[root]\nafter=3');
        assert.deepStrictEqual(result, {before: '1', after: '3'});
    });

    it('must continue skipping variables across consecutive invalid sections', () => {
        const result = readIni('[bad alias]\nx=1\n[also bad]\ny=2\n[valid "alias"]\nz=3');
        assert.deepStrictEqual(result, {alias: {z: '3'}});
    });

    it('must not treat comments or unrelated garbage as invalid section headers', () => {
        const result = readIni('[valid]\nbefore=1\n# [bad alias]\n; [bad alias]\ngarbage\nafter=2');
        assert.deepStrictEqual(result, {valid: {before: '1', after: '2'}});
    });

    it('must not treat a section embedded in garbage as a valid header', () => {
        const result = readIni('[bad alias]\nx=1\ngarbage [root]\ny=2\n[valid]\nz=3');
        assert.deepStrictEqual(result, {valid: {z: '3'}});
    });

    it('must accept comments after valid section headers', () => {
        const result = readIni('[first] # comment\nx=1\n[second "alias"] ; comment\ny=2');
        assert.deepStrictEqual(result, {first: {x: '1'}, alias: {y: '2'}});
    });

    it('must ignore comment content after an aliased section header', () => {
        const result = readIni('[svc "good"] # [example "bad"]\nx=1');
        assert.deepStrictEqual(result, {good: {x: '1'}});
    });

    it('must preserve backslashes and brackets inside section aliases', () => {
        const path = 'C:\\logs\\';
        const bracketed = 'folder\\]name';
        const result = readIni(
            `[svc "${path}"] # comment\nx=1\n[svc "${bracketed}"]\ny=2`);
        assert.deepStrictEqual(result, {[path]: {x: '1'}, [bracketed]: {y: '2'}});
    });

    it('must restore converter metadata when a valid section follows an invalid section', () => {
        const sections: Array<{name: string, alias?: string} | undefined> = [];
        readIni('[old]\na=1\n[bad alias]\nb=2\n[new "alias"]\nc=3\n[global]\nd=4',
            ({value, section}) => {
                sections.push(section);
                return value;
            });
        assert.deepStrictEqual(sections, [
            {name: 'old', alias: undefined},
            {name: 'new', alias: 'alias'},
            undefined
        ]);
    });
});

describe('parse issue reporting', () => {
    it('reports ignored lines in order with original text and physical line numbers', () => {
        const issues: Array<[string, number]> = [];
        const converted: string[] = [];
        const text = [
            '  # comment',
            '',
            'root=1',
            '  bad key=2  ',
            '[good] # comment',
            'valid=3',
            '  [bad alias]  ',
            ' skipped=4 ',
            '; comment',
            'invalid text',
            '[also bad]',
            'again=5',
            '[good]',
            'after=6',
            '[root]',
            'last=7',
            ''
        ].join('\r\n');
        const result = readIni(text, ({key, value}) => {
            converted.push(key);
            return Number(value);
        }, (line, number) => issues.push([line, number]));

        assert.deepStrictEqual(result, {root: 1, good: {valid: 3, after: 6}, last: 7});
        assert.deepStrictEqual(converted, ['root', 'valid', 'after', 'last']);
        assert.deepStrictEqual(issues, [
            ['  bad key=2  ', 4],
            ['  [bad alias]  ', 7],
            [' skipped=4 ', 8],
            ['invalid text', 10],
            ['[also bad]', 11],
            ['again=5', 12]
        ]);
    });

    it('reports malformed lines without a converter and preserves non-line-ending characters', () => {
        const issues: Array<[string, number]> = [];
        assert.deepStrictEqual(readIni('bad\r key=2\nnot a key', undefined,
            (line, number) => issues.push([line, number])), {});
        assert.deepStrictEqual(issues, [['bad\r key=2', 1], ['not a key', 2]]);
    });

    it('propagates errors thrown by the issue callback', () => {
        const error = new Error('issue callback failed');
        assert.throws(() => readIni('invalid', undefined, () => { throw error; }),
            (actual: unknown) => actual === error);
    });
});

describe('converted values and sections', () => {
    it('must replace a converted object with a section without mutating it', () => {
        const original = Object.freeze({original: true});
        const result = readIni('service=value\n[service]\nx=1\n[service]\ny=2', ({value}) =>
            value === 'value' ? original : value);
        assert.deepStrictEqual(result, {service: {x: '1', y: '2'}});
        assert.deepStrictEqual(original, {original: true});
    });

    it('must replace a section overwritten by a converted object', () => {
        const original = {original: true};
        const result = readIni('[service]\nx=1\n[root]\nservice=value\n[service]\ny=2', ({value}) =>
            value === 'value' ? original : value);
        assert.deepStrictEqual(result, {service: {y: '2'}});
        assert.deepStrictEqual(original, {original: true});
    });

    it('must accept typed converters returning values rather than result objects', () => {
        const root = readIni<{port: number}>('port=123', ({value}) => {
            const text: string = value;
            // @ts-expect-error The input value is a string, not a number.
            const number: number = value;
            void number;
            return Number(text);
        });
        const nested = readIni<{server: {port: number}}>(
            '[server]\nport=456', ({key, value}) => {
                assert.ok(key === 'server' || key === 'port');
                return Number(value);
            });
        assert.deepStrictEqual(root, {port: 123});
        assert.deepStrictEqual(nested, {server: {port: 456}});
    });

    it('must expose keys from optional and nullable sections to typed converters', () => {
        type Config = {
            server?: {port: number},
            database: {timeout: number} | null
        };
        const result = readIni<Config>('[server]\nport=456\n[database]\ntimeout=30', ({key, value}) => {
            if (key === 'port' || key === 'timeout') {
                return Number(value);
            }
            return value;
        });
        assert.deepStrictEqual(result, {server: {port: 456}, database: {timeout: 30}});
    });

    it('must provide string keys to converters without a result type', () => {
        const keys: string[] = [];
        const result = readIni('root=1\n[server]\nport=2', ({key, value}) => {
            keys.push(key.toUpperCase());
            return value;
        });
        assert.deepStrictEqual(keys, ['ROOT', 'PORT']);
        assert.deepStrictEqual(result, {root: '1', server: {port: '2'}});
    });

    it('must not include undefined in optional section keys', () => {
        type Config = {server?: {port: number}, database: {timeout: number} | null};
        const keys: string[] = [];
        const result = readIni<Config>('[server]\nport=456\n[database]\ntimeout=30', ({key, value}) => {
            keys.push(key.toUpperCase());
            return Number(value);
        });
        assert.deepStrictEqual(keys, ['PORT', 'TIMEOUT']);
        assert.deepStrictEqual(result, {server: {port: 456}, database: {timeout: 30}});
    });

    it('must support recursive result types in converters', () => {
        type Config = {name: string, child: Config};
        const result = readIni<Config>('name=hello\n[child]\nname=world', ({key, value}) =>
            key === 'name' ? value.toUpperCase() : value);
        assert.deepStrictEqual(result, {name: 'HELLO', child: {name: 'WORLD'}});
    });

    it('must expose union, numeric and arbitrary section keys as strings', () => {
        type Config = {
            server: {port: number} | {host: string} | null,
            codes: {80: string},
            extra: Record<string, string>
        };
        const keys: string[] = [];
        const result = readIni<Config>(
            '[server]\nport=80\nhost=localhost\n[codes]\n80=http\n[extra]\nother=value',
            ({key, value}) => {
                keys.push(key.toUpperCase());
                return key === 'port' ? Number(value) : value;
            });
        assert.deepStrictEqual(keys, ['PORT', 'HOST', '80', 'OTHER']);
        assert.deepStrictEqual(result, {
            server: {port: 80, host: 'localhost'},
            codes: {'80': 'http'},
            extra: {other: 'value'}
        });
    });

    it('must accept string keys when a converted value has an any type', () => {
        type Config = {value: any};
        const result = readIni<Config>('value=hello', ({key, value}) =>
            key.toUpperCase() === 'VALUE' ? value : null);
        assert.deepStrictEqual(result, {value: 'hello'});
    });

    it('must retain specific keys for typed converters', () => {
        type Keys = INI_Key<{server?: {port: number}}>;
        const valid: Keys[] = ['server', 'port'];
        // @ts-expect-error Keys outside the declared root and section are not allowed.
        const invalid: Keys = 'unrelated';
        void invalid;
        assert.deepStrictEqual(valid, ['server', 'port']);
    });
});

describe('readIniFile', () => {
    it('forwards the issue callback', () => {
        const issues: Array<[string, number]> = [];
        const result = readIniFile(`${inputsFolder}/complex.ini`, undefined,
            (line, number) => issues.push([line, number]));
        assert.deepStrictEqual(issues, [['garbage', 19]]);
        assert.deepStrictEqual(result['special'], {msg: 'world'});
    });

    it('must read global values', () => {
        const result = readIniFile(`${inputsFolder}/simple.ini`);
        assert.deepStrictEqual(result, {
            GREETING: 'Hello World!',
            VALUE: '123'
        });
    });
    it('must provide string keys to converters without a result type', () => {
        const result = readIniFile(`${inputsFolder}/simple.ini`, ({key, value}) =>
            key.toLowerCase() === 'value' ? Number(value) : value);
        assert.deepStrictEqual(result, {GREETING: 'Hello World!', VALUE: 123});
    });
    it('must read root values', () => {
        type rootType = {
            DB_HOST: string,
            DB_USER: string,
            DB_PORT: string
        };
        const result = readIniFile<rootType>(`${inputsFolder}/complex.ini`);
        assert.strictEqual(result.DB_HOST, 'localhost');
        assert.strictEqual(result.DB_USER, 'guest');
        assert.strictEqual(result.DB_PORT, '123');
    });
    it('must process sections', () => {
        const result = readIniFile(`${inputsFolder}/complex.ini`);
        assert.deepStrictEqual(result['my-section'], {'extra.value': '567', 'one-more': 'hello'});
    });
    it('must convert untyped values', () => {
        const result = readIniFile(`${inputsFolder}/complex.ini`, ({key, value}) => {
            if (key === 'DB_PORT' || key === 'extra.value') {
                return Number(value);
            }
            return value;
        });
        assert.deepStrictEqual(result['DB_PORT'], 123);
        assert.deepStrictEqual(result['my-section']['extra.value'], 567);
    });
    it('must convert typed values', () => {
        type complexType = {
            DB_PORT: number,
            'extra.value': number
        };
        const result = readIniFile<complexType>(`${inputsFolder}/complex.ini`, ({key, value}) => {
            if (key === 'DB_PORT' || key === 'extra.value') {
                return Number(value);
            }
            return value;
        });
        assert.deepStrictEqual(result['DB_PORT'], 123);
        assert.deepStrictEqual(result['my-section']['extra.value'], 567);
    });
    it('must handle verbose syntax', () => {
        const result = readIniFile(`${inputsFolder}/verbose.ini`);
        assert.deepStrictEqual(result, {
            'one.two.three.four': {
                '__first-$': '1'
            },
            '$one-two2-3_4': {
                '$---second-.bla': '2'
            },
            '--__third_$': {
                'third': '3'
            },
            'hello there! :)': {
                fourth: '4'
            }
        });
    });
    it('must handle unknown types', () => {
        const result = readIniFile(`${inputsFolder}/complex.ini`);
        assert.deepStrictEqual(result['DB_PORT'], '123');
        assert.deepStrictEqual(result['special'].msg, 'world');
    });
    it('must handle all templated types', () => {
        type complexType = {
            DB_PORT: string,
            special: {
                msg: string
            }
        };
        const result = readIniFile<complexType>(`${inputsFolder}/complex.ini`);
        assert.deepStrictEqual(result.DB_PORT, '123');
        assert.deepStrictEqual(result.special.msg, 'world');
    });
});
