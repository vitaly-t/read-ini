import {readIni, readIniFile} from '../src';

describe('prototype pollution', () => {
    const toStringBefore = Object.prototype.toString;
    const check = () => {
        expect(Object.prototype.toString).toBe(toStringBefore);
        expect(Object.keys(Object.prototype)).toEqual([]);
        expect(Object.getPrototypeOf({})).toBe(Object.prototype);
        expect(({} as any).polluted).toBeUndefined();
        expect((toStringBefore as any).call).toBe(Function.prototype.call);
    };
    it('must isolate [__proto__] section', () => {
        const seen: any[] = [];
        const r: any = readIni('top=1\n[a]\nx=1\n[__proto__]\npolluted=yes', ({value, section}) => {
            seen.push(section?.name);
            return value;
        });
        check();
        expect(r.top).toBe('1');
        expect(r.a).toEqual({x: '1'});
        expect(seen).toEqual([undefined, 'a', '__proto__']);
        expect(Object.getOwnPropertyDescriptor(r, '__proto__')?.value).toEqual({polluted: 'yes'});
        expect(Object.getPrototypeOf(r)).toBe(Object.prototype);
    });
    it('must isolate aliased __proto__ section', () => {
        const r: any = readIni('[x "__proto__"]\npolluted=yes');
        check();
        expect(Object.getOwnPropertyDescriptor(r, '__proto__')?.value).toEqual({polluted: 'yes'});
    });
    it('must not write into inherited members', () => {
        const r: any = readIni('[toString]\ncall=x\n[valueOf]\ncall=y');
        check();
        expect(r.toString).toEqual({call: 'x'});
        expect(r.valueOf).toEqual({call: 'y'});
    });
    it('must handle [constructor]', () => {
        const r: any = readIni('[constructor]\nprototype=x\npolluted=y');
        check();
        expect(r.constructor).toEqual({prototype: 'x', polluted: 'y'});
        expect(Object.prototype.constructor).toBe(Object);
    });
    it('must handle a __proto__ key', () => {
        const r: any = readIni('__proto__=x\npolluted=y');
        check();
        expect(Object.getPrototypeOf(r)).toBe(Object.prototype);
        expect(Object.getOwnPropertyDescriptor(r, '__proto__')?.value).toBe('x');
        expect(r.polluted).toBe('y');
    });
    it('must replace a scalar with a section of the same name', () => {
        const r: any = readIni('a=1\n[a]\nb=2');
        expect(r.a).toEqual({b: '2'});
    });
});

const inputsFolder = './test/inputs';

describe('readIniFile', () => {
    it('must read global values', () => {
        const result = readIniFile(`${inputsFolder}/simple.ini`);
        expect(result).toEqual({
            GREETING: 'Hello World!',
            VALUE: '123'
        });
    });
    it('must process sections', () => {
        const result = readIniFile(`${inputsFolder}/complex.ini`);
        expect(result['my-section']).toEqual({'extra.value': '567', 'one-more': 'hello'});
    });
    it('must convert untyped values', () => {
        const result = readIniFile(`${inputsFolder}/complex.ini`, ({key, value}) => {
            if (key === 'DB_PORT' || key === 'extra.value') {
                return Number(value);
            }
            return value;
        });
        expect(result['DB_PORT']).toEqual(123);
        expect(result['my-section']['extra.value']).toEqual(567);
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
        expect(result['DB_PORT']).toEqual(123);
        expect(result['my-section']['extra.value']).toEqual(567);
    });
    it('must handle verbose syntax', () => {
        const result = readIniFile(`${inputsFolder}/verbose.ini`);
        expect(result).toEqual({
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
        expect(result['DB_PORT']).toEqual('123');
        expect(result['special'].msg).toEqual('world');
    });
    it('must handle all templated types', () => {
        type complexType = {
            DB_PORT: string,
            special: {
                msg: string
            }
        };
        const result = readIniFile<complexType>(`${inputsFolder}/complex.ini`);
        expect(result.DB_PORT).toEqual('123');
        expect(result.special.msg).toEqual('world');
    });
});
