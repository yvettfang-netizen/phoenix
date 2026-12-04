import type { ComponentPropsWithoutRef } from 'react';

type ImageProps = Pick<ComponentPropsWithoutRef<'img'>,
  'src' | 'alt' | 'width' | 'height' | 'sizes' | 'className'> & {
    fill?: boolean;
    priority?: boolean;
    unoptimized?: boolean;
  };

// The isolated workbench has no Next image service or route context. Its
// approved artwork already uses a static, unoptimized asset.
export default function WorkbenchImage({src,alt,width,height,sizes,className,fill,priority}: ImageProps) {
  return <img src={src} alt={alt} width={width} height={height} sizes={sizes} className={className}
    loading={priority ? 'eager' : 'lazy'}
    style={fill ? {position:'absolute',inset:0,width:'100%',height:'100%'} : undefined} />;
}
