const NAME_LOGIN_ID = "242512d8-66b1-4306-a124-f0c1aed74b72"
const NAME_LOGIN = "missionshaus"

export function nameLoginAllowed(subscriberId: string) {
  return subscriberId === NAME_LOGIN_ID
}

export function isNameLogin(value: string, subscriberId = "") {
  return value.trim().toLowerCase() === NAME_LOGIN && (subscriberId === "" || subscriberId === NAME_LOGIN_ID)
}
