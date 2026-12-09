/**
 * Where the page that asks about the requirements runs. An installer opens its window on the machine of the server,
 * so a page on another device (over remote access or the network) is offered none and may start none.
 */
export type RequirementRequester = { readonly onServerMachine: boolean };
