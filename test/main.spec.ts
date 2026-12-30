import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {readIni, readIniFile} from '../src';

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

describe('readIniFile', () => {
    it('must read global values', () => {
        const result = readIniFile(`${inputsFolder}/simple.ini`);
        assert.deepStrictEqual(result, {
            GREETING: 'Hello World!',
            VALUE: '123'
        });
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
