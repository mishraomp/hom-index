export interface Item {
  id: string;
  name: string;
  location: string;
  quantity: number;
  photoPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NewItem {
  name: string;
  location: string;
  quantity?: number;
  photoPath?: string | null;
}

export interface ItemUpdate {
  name?: string;
  location?: string;
  quantity?: number;
  photoPath?: string | null;
}
