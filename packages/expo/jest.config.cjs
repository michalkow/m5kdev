module.exports = {
  testEnvironment: "jsdom",
  roots: ["<rootDir>/tests"],
  moduleNameMapper: {
    "^react-native$": "<rootDir>/tests/native.tsx",
    "^@m5kdev/commons/(.*)$": "<rootDir>/../commons/src/$1",
  },
  transform: {
    "^.+\\.[jt]sx?$": [
      "ts-jest",
      {
        isolatedModules: true,
        tsconfig: {
          jsx: "react-jsx",
          module: "commonjs",
          esModuleInterop: true,
          ignoreDeprecations: "6.0",
        },
      },
    ],
  },
};
