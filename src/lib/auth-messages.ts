type AuthFailure = { code?: string; status?: number; name?: string } | null | undefined;
export function recoveryErrorMessage(error: AuthFailure): string {
  if (error?.status === 429 || ['over_email_send_rate_limit','over_request_rate_limit'].includes(error?.code || ''))
    return 'O limite de envio de e-mails foi atingido. Aguarde antes de solicitar outro link. Se continuar, avise o administrador.';
  if (error?.code === 'email_address_not_authorized')
    return 'O envio para esse endereço ainda não está habilitado. Peça ao administrador para configurar o serviço de e-mail.';
  if (['otp_expired','flow_state_expired','flow_state_not_found'].includes(error?.code || ''))
    return 'O link é inválido ou expirou. Solicite um novo link e abra apenas o mais recente no mesmo navegador.';
  if (error?.name === 'RequestTimeoutError') return 'A solicitação demorou para responder. Confira sua caixa de entrada antes de pedir outro link.';
  return 'Não foi possível solicitar a recuperação agora. Confira sua conexão e tente novamente mais tarde.';
}
