import {readIniFile} from '../src';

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
