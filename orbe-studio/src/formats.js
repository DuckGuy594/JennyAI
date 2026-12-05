/**
 * Versões dos formatos locais do Orbe Studio.
 *
 * Elas só mudam em uma versão maior do aplicativo. Enquanto a versão for a
 * mesma, campos existentes não são removidos nem renomeados. Um arquivo de
 * versão futura é recusado com mensagem clara em vez de ser rebaixado.
 */
export const PROFILE_STATE_VERSION = 1;
export const BACKUP_SCHEMA_VERSION = 1;
export const PACK_SCHEMA_VERSION = 2;
export const PACK_SCHEMA_VERSIONS = Object.freeze([1, 2]);
export const SUPPORT_SCHEMA_VERSION = 1;
export const LIBRARY_SCHEMA_VERSION = 1;
export const TOOLS_SCHEMA_VERSION = 1;
