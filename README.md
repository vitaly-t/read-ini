# read-ini

[![ci](https://github.com/vitaly-t/read-ini/actions/workflows/ci.yml/badge.svg)](https://github.com/vitaly-t/read-ini/actions/workflows/ci.yml)
[![Node Version](https://img.shields.io/badge/nodejs-18%20--%2026-green.svg?logo=node.js&style=flat)](https://nodejs.org)

Strongly-typed reader of `.ini` and `.env` for NodeJS.

## Install

```
$ npm i read-ini
```

## Usage

The API contains just two functions:

* [readIni] - takes `.ini`/`.env`-like text content, parses it and returns a JSON object.
* [readIniFile] - synchronously reads a text file and then forwards text into [readIni].

Both functions accept a template type for strongly-typed output.

The library supports sections, with aliases. 

**INI file example**

```ini
# full-line comment can start with #
SHARED_VALUE = some text

; full-line comment can start with ; 
[database]
DB_HOST = localhost
DB_PORT = 123
```

Reading the file above...

```ts
import {readIniFile} from 'read-ini';

readIniFile('./file.ini'); //=> JSON object
```

**Output:**

```js
{
    SHARED_VALUE: 'some text',
    database: {
        DB_HOST: 'localhost',
        DB_PORT: '123'
    }
}
```

### Value-type conversion

You can pass in an optional callback, as the second parameter, to convert values.
The result type is not checked against the values returned by the callback.
Converter keys are strings; with a result type, their type includes root and section keys.

```ts
readIniFile('./file.ini', ({key, value, section}) => {
    if (key === 'DB_PORT') {
        return parseInt(value); // convert to integer
    }
    return value; // else return the value
});
```

**Output:**

```js
{
    SHARED_VALUE: 'some text', 
    database: {
        DB_HOST: 'localhost',
        DB_PORT: 123
    }
}
```

### Value Resolution

Repeated keys-values simply overwrite preceding values.

Repeated sections are automatically extended with new key-values, while overwriting the ones repeated.

Key-values inside malformed sections are ignored.

### Reporting parse issues

Pass an optional third argument to `readIni` or `readIniFile` to receive ignored
malformed lines and key-value lines skipped inside malformed sections. The callback
receives the original line text without its line ending and its 1-based line number.
Blank lines and comments are not reported.

```ts
readIni('valid=1\nbad key=2', undefined, (text, line) => {
    console.warn(`Ignored line ${line}: ${text}`);
});
```

### Section Aliases

Optional section aliases are supported: `[section "alias"]`. The alias simply replaces the section name, and it is there to allow extra flexibility in how to structure sections.

**Example:**

```ini
message = hello
[server "sftp"]
address = 1.2.3.4
[auth "sftp"]
pass = 123
[misc "root"]
access = private 
```

**Output:**

```js
{message: "hello", access: "private", sftp: {address: "1.2.3.4", pass: "123"}}
```

### Global / Root Sections

Section names `global` + `root` are reserved (case-insensitive), to inject variables into the global / root scope from anywhere inside an INI file. The same works for any section with `global`/`root` as alias.

### Environment Variables

Quite often you may need key-values to reference environment variables, like in case of security-sensitive parameters.  

Below is an example of replacing such values from the environment variables. It specifically uses Windows `%name%` notation
rather than Linux `$name` one, as Windows one is less conflict-prone (it wraps name from both sides). 

```ts
/**
 * Replaces every environment variable tag of %name% with the value from `process.env`
 *
 * It throws when the variable is `undefined`.
 */
function replaceEnvVariables(txt: string): string {
    return txt.replace(/%(\w+)%/g, (s, name) => {
        const value = process.env[name];
        if (value === undefined) {
            throw new Error(`Environment variable "${name}" not set.`);
        }
        return value;
    });
}
```

**Input:**

```ini
SFTP_SRV = %SFTP_SERVER%
SFTP_USR = %SFTP_USER%
SFTP_PWD = %SFTP_PASSWORD%

ERR_MSG = Connection %SFTP_USER%@%SFTP_SERVER% has failed 
```

**Reading & Parsing:**

```ts
const result = readIniFile('./input.ini', ({value}) => {
    return replaceEnvVariables(value);
});
```

[readIni]:https://github.com/vitaly-t/read-ini/blob/main/src/index.ts#L56

[readIniFile]:https://github.com/vitaly-t/read-ini/blob/main/src/index.ts#L117
