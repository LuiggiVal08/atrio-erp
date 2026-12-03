export interface DianSoapRequest {
  fileName: string;
  contentFileBase64: string;
  testSetId?: string;
}

export interface DianSoapResponse {
  success: boolean;
  statusCode?: string;
  statusDescription?: string;
  statusMessage?: string;
  isValid?: boolean;
  xmlBase64Bytes?: string;
  applicationResponseXml?: string;
  trackId?: string;
  errors?: string[];
  raw?: Record<string, unknown>;
}

export interface DianStatusRequest {
  trackId: string;
}

export interface DianSoapClient {
  sendBillSync(request: DianSoapRequest): Promise<DianSoapResponse>;
  sendTestSetAsync(request: DianSoapRequest): Promise<DianSoapResponse>;
  getStatus(request: DianStatusRequest): Promise<DianSoapResponse>;
}

export const DIAN_SOAP_CLIENT = 'DianSoapClient';
